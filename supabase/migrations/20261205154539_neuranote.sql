
create schema neuranote;
revoke all on schema neuranote from public, anon, authenticated;
create role neuranote_backend login noinherit;
grant usage on schema neuranote to neuranote_backend;

create table neuranote.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text not null unique,
    name text not null check (length(name) between 1 and 100),
    bio text not null default ''
);
create table neuranote.organizations (
    id uuid primary key default gen_random_uuid(),
    name text not null check (length(name) between 1 and 100),
    admin_id uuid not null references neuranote.profiles on delete restrict
);
create index organizations_admin on neuranote.organizations(admin_id);
create table neuranote.members (
    organization_id uuid references neuranote.organizations on delete cascade,
    user_id uuid references neuranote.profiles on delete cascade,
    role text not null check (role in ('viewer', 'developer', 'manager')),
    primary key (organization_id, user_id)
);
create index members_user on neuranote.members(user_id);
create table neuranote.invites (
    token_hash text primary key,
    organization_id uuid not null references neuranote.organizations on delete cascade,
    email text not null,
    role text not null check (role in ('viewer', 'developer', 'manager')),
    expires_at timestamptz not null default now() + interval '7 days'
);
create index invites_organization on neuranote.invites(organization_id);

create table neuranote.notes (
    id uuid primary key default gen_random_uuid(),
    author uuid references neuranote.profiles on delete set null,
    owner_id uuid references neuranote.profiles on delete cascade,
    organization_id uuid references neuranote.organizations on delete cascade,
    title text not null check (length(title) between 1 and 200),
    content text not null default '',
    category text not null,
    keywords text[] not null default '{}',
    history jsonb not null default '[]',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (num_nonnulls(owner_id, organization_id) = 1)
);
create unique index notes_personal_title on neuranote.notes(owner_id, lower(title)) where owner_id is not null;
create unique index notes_company_title on neuranote.notes(organization_id, lower(title)) where organization_id is not null;
create index notes_author on neuranote.notes(author);
create table neuranote.links (
    source_id uuid references neuranote.notes on delete cascade,
    target_id uuid references neuranote.notes on delete cascade,
    kind text check (kind in ('manual', 'wiki')),
    primary key (source_id, target_id, kind),
    check (source_id <> target_id)
);
create index links_target on neuranote.links(target_id);
create table neuranote.tasks (
    id uuid primary key default gen_random_uuid(),
    note_id uuid not null references neuranote.notes on delete cascade,
    description text not null,
    completed boolean not null default false,
    priority text not null check (priority in ('low', 'medium', 'high')),
    due_date timestamptz,
    occurrence uuid not null default gen_random_uuid(),
    queued boolean not null default false,
    created_at timestamptz not null default now()
);
create index tasks_note on neuranote.tasks(note_id);
create index tasks_due on neuranote.tasks(due_date)
    where due_date is not null and not completed and not queued;
create table neuranote.attachments (
    id uuid primary key default gen_random_uuid(),
    note_id uuid not null references neuranote.notes on delete cascade,
    name text not null,
    file_type text not null,
    size integer not null check (size > 0)
);
create index attachments_note on neuranote.attachments(note_id);
create table neuranote.storage_cleanup (id uuid primary key);

create table neuranote.deliveries (
    id uuid primary key default gen_random_uuid(),
    kind text not null check (kind in ('welcome', 'reminder')),
    occurrence uuid not null,
    recipient_id uuid not null references neuranote.profiles on delete cascade,
    task_id uuid references neuranote.tasks on delete cascade,
    status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'cancelled')),
    attempts integer not null default 0,
    first_attempt timestamptz,
    next_attempt timestamptz not null default now(),
    provider_id text,
    unique(kind, occurrence, recipient_id)
);
create index deliveries_pending on neuranote.deliveries(next_attempt) where status='pending';
create index deliveries_recipient on neuranote.deliveries(recipient_id);
create index deliveries_task on neuranote.deliveries(task_id);

-- Perfis e boas-vindas surgem no mesmo commit da confirmação, mesmo sem uma aba aberta.
create function neuranote.confirmed_account() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    if new.email_confirmed_at is not null and new.email is not null then
        insert into neuranote.profiles (id, email, name)
        values (new.id, lower(new.email), left(coalesce(
            nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
            nullif(btrim(split_part(new.email, '@', 1)), ''), 'Usuário'), 100))
        on conflict (id) do update set email = excluded.email;

        insert into neuranote.deliveries (kind, occurrence, recipient_id)
        values ('welcome', new.id, new.id)
        on conflict (kind, occurrence, recipient_id) do nothing;
    end if;
    return new;
end;
$$;
revoke all on function neuranote.confirmed_account() from public;
create trigger neuranote_confirmed_account
after insert or update of email_confirmed_at, email on auth.users
for each row execute function neuranote.confirmed_account();

create function neuranote.queue_file_cleanup() returns trigger
language plpgsql set search_path = ''
as $$
begin
    insert into neuranote.storage_cleanup(id) values (old.id) on conflict do nothing;
    return old;
end;
$$;
revoke all on function neuranote.queue_file_cleanup() from public;
create trigger neuranote_attachment_deleted after delete on neuranote.attachments
for each row execute function neuranote.queue_file_cleanup();

grant select, insert, update, delete on all tables in schema neuranote to neuranote_backend;
insert into storage.buckets (id, name, public, file_size_limit)
values ('neuranote-anexos', 'neuranote-anexos', false, 10485760);

create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists supabase_vault with schema vault;

-- A configuração de URL e segredo é feita no Vault do ambiente.
select cron.schedule('neuranote-notificacoes', '* * * * *', $job$
    select net.http_post(
        url := endpoint.decrypted_secret,
        headers := jsonb_build_object('Authorization', 'Bearer ' || secret.decrypted_secret),
        timeout_milliseconds := 90000
    )
    from vault.decrypted_secrets endpoint, vault.decrypted_secrets secret
    where endpoint.name='neuranote_cron_endpoint' and secret.name='neuranote_cron_secret'
      and (exists (select 1 from neuranote.tasks where not completed and not queued and due_date <= now())
        or exists (select 1 from neuranote.deliveries where status='pending' and next_attempt <= now())
        or exists (select 1 from neuranote.storage_cleanup));
$job$);
