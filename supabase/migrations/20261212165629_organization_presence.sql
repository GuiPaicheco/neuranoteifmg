create policy neuranote_read_organization_presence on realtime.messages
    for select to authenticated
    using (
        extension = 'presence'
        and topic = (select realtime.topic())
        and (select realtime.topic()) like 'neuranote:organization:%'
        and (select neuranote.can_subscribe_to_notes(realtime.topic()))
    );

create policy neuranote_publish_organization_presence on realtime.messages
    for insert to authenticated
    with check (
        extension = 'presence'
        and topic = (select realtime.topic())
        and (select realtime.topic()) like 'neuranote:organization:%'
        and (select neuranote.can_subscribe_to_notes(realtime.topic()))
    );
