alter table neuranote.profiles
    add column account_kind text check (account_kind in ('personal', 'organization')),
    add column organization_name text,
    add column participants jsonb not null default '[]'::jsonb,
    add column account_revision integer not null default 0,
    add constraint profile_account_configuration check (
        case account_kind
            when 'organization' then organization_name is not null
                and length(btrim(organization_name)) between 1 and 100
                and jsonb_array_length(participants) between 1 and 50
            else organization_name is null and participants = '[]'::jsonb
        end
    );
