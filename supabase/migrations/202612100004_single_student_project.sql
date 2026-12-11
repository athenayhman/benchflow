begin;
create function benchflow_private.limit_student_project_membership()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  member_role text;
  previous_project_id uuid;
begin
  if tg_op = 'UPDATE' then previous_project_id := old.project_id; end if;
  -- Serialize concurrent assignments for the same lab member, including at repeatable read.
  update public.lab_memberships
    set role = role
    where lab_id = new.lab_id and user_id = new.user_id
    returning role into member_role;
  if member_role = 'student' and exists (
    select 1 from public.project_memberships m
    where m.lab_id = new.lab_id and m.user_id = new.user_id
      and m.project_id <> new.project_id
      and m.project_id is distinct from previous_project_id
  ) then
    raise exception 'This student already has a project in this lab';
  end if;
  return new;
end;
$$;
revoke all on function benchflow_private.limit_student_project_membership() from public, anon, authenticated;
create trigger limit_student_project_membership
before insert or update of project_id, lab_id, user_id on public.project_memberships
for each row execute function benchflow_private.limit_student_project_membership();
commit;
