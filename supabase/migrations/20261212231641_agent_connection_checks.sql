alter table neuranote.agent_connections
    add column check_code_hash text,
    add column check_expires_at timestamptz,
    add column check_verified_at timestamptz;

grant update (check_code_hash, check_expires_at, check_verified_at, added_by_name)
    on neuranote.agent_connections to neuranote_backend;
