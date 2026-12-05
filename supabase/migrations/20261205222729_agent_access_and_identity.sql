alter table neuranote.agent_connections
    add column access_mode text check (access_mode in ('view', 'edit', 'create', 'full'));

grant update (name) on neuranote.agent_connections to neuranote_backend;

-- Preserve the origin when the connection is revoked.
alter table neuranote.notes add column created_by_agent_id uuid;
