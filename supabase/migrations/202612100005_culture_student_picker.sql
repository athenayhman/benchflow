begin;

create function benchflow_private.culture_student_roster(p_lab_id uuid)
returns table(project_id uuid, student_id uuid, student_name text)
language sql stable security definer set search_path = '' as $$
  select pm.project_id, pm.user_id,
    coalesce(nullif(btrim(profile.display_name),''), nullif(account.email,''), 'Student')
  from public.project_memberships pm
  join public.lab_memberships lm on lm.lab_id=pm.lab_id and lm.user_id=pm.user_id
  join auth.users account on account.id=pm.user_id
  left join public.profiles profile on profile.id=pm.user_id
  where pm.lab_id=p_lab_id and lm.role='student' and benchflow_private.is_reviewer(p_lab_id)
  order by 3, 2, 1;
$$;
revoke all on function benchflow_private.culture_student_roster(uuid) from public, anon, authenticated;
grant execute on function benchflow_private.culture_student_roster(uuid) to authenticated;

create function public.culture_student_roster(p_lab_id uuid)
returns table(project_id uuid, student_id uuid, student_name text)
language sql stable security invoker set search_path = '' as $$
  select * from benchflow_private.culture_student_roster(p_lab_id);
$$;
revoke all on function public.culture_student_roster(uuid) from public, anon, authenticated;
grant execute on function public.culture_student_roster(uuid) to authenticated;

create function benchflow_private.validate_culture_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  owner_id uuid := nullif(new.data->>'ownerUserId','')::uuid;
  reviewer boolean := coalesce(benchflow_private.is_reviewer(new.lab_id),false);
  owner_label text;
begin
  if tg_op='UPDATE' and (new.data->>'ownerUserId',new.data->>'owner')
    is not distinct from (old.data->>'ownerUserId',old.data->>'owner') then
    return new;
  end if;

  if actor is not null and not reviewer then
    if tg_op='UPDATE' or (owner_id is not null and owner_id<>actor) then
      raise exception 'Only lab mentors can reassign a culture';
    end if;
    owner_id := actor;
  end if;
  if owner_id is null then return new; end if;

  select coalesce(nullif(btrim(p.display_name),''), nullif(u.email,''), 'Student') into owner_label
  from public.project_memberships pm
  join public.lab_memberships lm on lm.lab_id=pm.lab_id and lm.user_id=pm.user_id
  join auth.users u on u.id=pm.user_id
  left join public.profiles p on p.id=pm.user_id
  where pm.project_id=new.project_id and pm.lab_id=new.lab_id
    and pm.user_id=owner_id and lm.role='student'
  for key share of pm;
  if not found then raise exception 'Select a student assigned to this project'; end if;
  new.data := new.data||jsonb_build_object('ownerUserId',owner_id,'owner',owner_label);
  return new;
end;
$$;
revoke all on function benchflow_private.validate_culture_owner() from public, anon, authenticated;

create trigger enforce_sample_owner
before insert or update on public.project_records
for each row when (new.kind='samples')
execute function benchflow_private.validate_culture_owner();

commit;
