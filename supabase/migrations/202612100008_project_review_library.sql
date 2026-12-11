begin;

alter table public.project_records
  drop constraint project_records_kind_check,
  add constraint project_records_kind_check check (kind in (
    'protocols','tasks','documents','sds','samples','reservations','deadlines',
    'expenses','budget','feedback','comments','literature','handoffs','material_labels','order_requests','review_readings'
  )),
  add constraint project_review_reading_fields check (kind<>'review_readings' or (
    coalesce(length(btrim(data->>'title')),0) between 1 and 180
    and coalesce(length(data->>'notes'),0)<=5000
    and coalesce(length(data->>'url'),0)<=2000
    and (coalesce(data->>'url','')='' or data->>'url' ~ '^https://[^[:space:]]+$')
    and (coalesce(length(btrim(data->>'notes')),0)>0 or coalesce(length(data->>'url'),0)>0)
  ));

create function benchflow_private.validate_review_reading()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  mentor_name text;
begin
  if actor is null then return new; end if;
  if not benchflow_private.is_reviewer(new.lab_id) then
    raise exception 'Mentor access is required to share project readings.';
  end if;
  if tg_op='INSERT' then
    select coalesce(nullif(btrim(p.display_name),''),nullif(split_part(u.email,'@',1),''),'Lab mentor')
      into mentor_name
    from auth.users u left join public.profiles p on p.id=u.id where u.id=actor;
    new.data := new.data||jsonb_build_object(
      'author',mentor_name,
      'date',timezone('America/Los_Angeles',now())::date
    );
  end if;
  return new;
end;
$$;
revoke all on function benchflow_private.validate_review_reading() from public,anon,authenticated;
create trigger enforce_review_reading
before insert or update on public.project_records
for each row when (new.kind='review_readings')
execute function benchflow_private.validate_review_reading();

commit;
