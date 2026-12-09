create function neuranote.can_subscribe_to_notes(topic text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
    viewer_id uuid := auth.uid();
    space_id uuid;
begin
    if viewer_id is null then
        return false;
    end if;
    if topic = 'neuranote:personal:' || viewer_id::text then
        return true;
    end if;
    if topic is null or topic !~ '^neuranote:organization:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
        return false;
    end if;
    space_id := split_part(topic, ':', 3)::uuid;
    return exists (
        select 1 from neuranote.organizations o
        where o.id = space_id and (o.admin_id = viewer_id or exists (
            select 1 from neuranote.members m
            where m.organization_id = o.id and m.user_id = viewer_id
        ))
    );
end;
$$;
revoke all on function neuranote.can_subscribe_to_notes(text) from public, anon, authenticated;
grant execute on function neuranote.can_subscribe_to_notes(text) to authenticated;

create policy neuranote_read_note_changes on realtime.messages
    for select to authenticated
    using (
        extension = 'broadcast'
        and topic = (select realtime.topic())
        and (select neuranote.can_subscribe_to_notes(realtime.topic()))
    );

create function neuranote.broadcast_note_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
    note_row neuranote.notes;
begin
    note_row := case when tg_op = 'DELETE' then old else new end;
    perform realtime.send(
        '{}'::jsonb,
        'notes_changed',
        case when note_row.organization_id is not null
            then 'neuranote:organization:' || note_row.organization_id::text
            else 'neuranote:personal:' || note_row.owner_id::text
        end,
        true
    );
    return null;
end;
$$;
revoke all on function neuranote.broadcast_note_change() from public, anon, authenticated;

create trigger neuranote_note_changed
    after insert or update or delete on neuranote.notes
    for each row execute function neuranote.broadcast_note_change();
