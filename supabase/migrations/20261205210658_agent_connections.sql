create table neuranote.agent_connections (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references neuranote.profiles on delete cascade,
    name text not null check (length(name) between 1 and 100),
    token_hash text not null unique,
    write_notes boolean not null default false,
    write_tasks boolean not null default false,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null default (now() + interval '30 days')
);
create index agent_connections_owner on neuranote.agent_connections(owner_id);

alter table neuranote.agent_connections enable row level security;
revoke all on neuranote.agent_connections from public, anon, authenticated;
grant select, insert, delete on neuranote.agent_connections to neuranote_backend;
create policy agent_connections_backend on neuranote.agent_connections
    to neuranote_backend using (true) with check (true);
