begin;

create function benchflow_private.guard_culture_end()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_op='UPDATE' and old.data->>'endedAt' is not null then
      raise exception 'This culture has ended.';
    end if;
    if new.data->>'endedAt' is not null then
      raise exception 'Use End culture to close the record.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function benchflow_private.guard_culture_end() from public,anon,authenticated;
create trigger guard_culture_end before insert or update on public.project_records
for each row when (new.kind='samples')
execute function benchflow_private.guard_culture_end();

create function benchflow_private.end_culture(p_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_email text;
  culture public.project_records%rowtype;
  ended_at timestamptz;
begin
  if actor is null then raise exception 'Sign in to end a culture.'; end if;
  select lower(email) into actor_email from auth.users where id=actor;

  select r.* into culture
  from public.project_records r
  where r.id=p_id and r.kind='samples' and benchflow_private.can_read_project(r.project_id)
    and (
      benchflow_private.is_reviewer(r.lab_id)
      or (benchflow_private.lab_role(r.lab_id)='student' and (
        r.data->>'ownerUserId'=actor::text
        or (nullif(r.data->>'ownerUserId','') is null and (
          lower(btrim(r.data->>'owner'))=actor_email
          or (r.created_by=actor and lower(btrim(coalesce(r.data->>'owner',''))) in ('',split_part(actor_email,'@',1)))
        ))
      ))
    )
  for update;
  if not found then raise exception 'Only the assigned student or a lab mentor can end this culture.'; end if;

  ended_at := (culture.data->>'endedAt')::timestamptz;
  if ended_at is null then
    ended_at := now();
    update public.project_records
    set data=data||jsonb_build_object('endedAt',ended_at)
    where id=p_id;
  end if;
  return ended_at;
end;
$$;

create function public.end_culture(p_id uuid)
returns timestamptz language sql security invoker set search_path = '' as $$
  select benchflow_private.end_culture(p_id);
$$;

revoke all on function benchflow_private.end_culture(uuid),public.end_culture(uuid) from public,anon,authenticated;
grant execute on function benchflow_private.end_culture(uuid),public.end_culture(uuid) to authenticated;

commit;
