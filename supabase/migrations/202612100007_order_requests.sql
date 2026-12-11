begin;

alter table public.project_records
  drop constraint project_records_kind_check,
  add constraint project_records_kind_check check (kind in (
    'protocols','tasks','documents','sds','samples','reservations','deadlines',
    'expenses','budget','feedback','comments','literature','handoffs','material_labels','order_requests'
  )),
  add constraint project_order_request_fields check (kind <> 'order_requests' or (
    coalesce(length(btrim(data->>'title')),0) between 1 and 300
    and coalesce(data->>'status','') in ('Requested','Reviewed')
    and coalesce(length(btrim(data->>'requester')),0) between 1 and 254
    and coalesce(data->>'date','') ~ '^\d{4}-\d{2}-\d{2}$'
  ));

create function benchflow_private.validate_order_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  requester_name text;
begin
  if tg_op='INSERT' and actor is not null then
    select coalesce(nullif(btrim(p.display_name),''),nullif(split_part(u.email,'@',1),''),'Lab member')
      into requester_name
    from auth.users u left join public.profiles p on p.id=u.id where u.id=actor;
    new.data := new.data||jsonb_build_object(
      'requester',requester_name,
      'date',timezone('America/Los_Angeles',now())::date,
      'status','Requested'
    );
  end if;
  if tg_op='UPDATE' and actor is not null then
    if not benchflow_private.is_reviewer(new.lab_id) then
      raise exception 'Mentor access is required to review an order request.';
    end if;
    if (new.data - 'status') is distinct from (old.data - 'status') then
      raise exception 'The submitted request cannot be changed during review.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function benchflow_private.validate_order_request() from public,anon,authenticated;
create trigger enforce_order_request
before insert or update on public.project_records
for each row when (new.kind='order_requests')
execute function benchflow_private.validate_order_request();

commit;
