
-- A tarefa pode desaparecer, mas o registro dos envios concluídos continua disponível.
alter table neuranote.deliveries drop constraint deliveries_task_id_fkey;
alter table neuranote.deliveries add constraint deliveries_task_id_fkey
    foreign key (task_id) references neuranote.tasks on delete set null;

create function neuranote.cancel_deleted_task() returns trigger
language plpgsql set search_path = ''
as $$
begin
    update neuranote.deliveries set status='cancelled'
    where task_id=old.id and status='pending';
    return old;
end;
$$;
revoke all on function neuranote.cancel_deleted_task() from public;
create trigger neuranote_task_deleted before delete on neuranote.tasks
for each row execute function neuranote.cancel_deleted_task();
