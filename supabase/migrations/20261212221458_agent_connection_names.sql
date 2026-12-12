alter table neuranote.agent_connections
    add column added_by_name text,
    add column name_set_by_owner boolean not null default false;

grant update (name_set_by_owner) on neuranote.agent_connections to neuranote_backend;
