begin;

create table benchflow_private.review_sessions (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.laboratories(id) on delete cascade,
  mentor_id uuid not null references auth.users(id) on delete cascade,
  session_date date not null,
  starts_at time not null,
  project_id uuid,
  foreign key (project_id, lab_id) references public.projects(id,lab_id) on delete cascade,
  unique(lab_id,session_date,mentor_id),
  check (starts_at < '24:00'::time)
);
alter table benchflow_private.review_sessions enable row level security;
revoke all on benchflow_private.review_sessions from public,anon,authenticated;
create unique index review_session_group_date_idx
  on benchflow_private.review_sessions(project_id,session_date) where project_id is not null;

create function benchflow_private.list_review_sessions(p_lab uuid)
returns table(id uuid, session_date date, starts_at time, mentor_name text, group_name text, status text, can_manage boolean)
language sql stable security definer set search_path = '' as $$
  select sessions.id,sessions.session_date,sessions.starts_at,
    coalesce(nullif(btrim(mentor.display_name),''),'Lab mentor'),
    case when member.user_id is not null or benchflow_private.is_reviewer(p_lab) then project.title end,
    case when sessions.project_id is null then 'open' when member.user_id is not null then 'mine' else 'booked' end,
    sessions.mentor_id=(select auth.uid()) and benchflow_private.is_reviewer(p_lab)
  from benchflow_private.review_sessions sessions
  join public.lab_memberships host on host.lab_id=sessions.lab_id and host.user_id=sessions.mentor_id
    and host.role in ('mentor','admin')
  left join public.profiles mentor on mentor.id=sessions.mentor_id
  left join public.projects project on project.id=sessions.project_id
  left join public.project_memberships member on member.project_id=project.id and member.user_id=(select auth.uid())
  where sessions.lab_id=p_lab and benchflow_private.lab_role(p_lab) is not null
    and (benchflow_private.is_reviewer(p_lab) or sessions.session_date+sessions.starts_at>timezone('America/Los_Angeles',now()))
  order by sessions.session_date,sessions.starts_at,sessions.id;
$$;

create function benchflow_private.change_review_session(
  p_lab uuid,p_action text,p_id uuid,p_date date,p_time time,p_project uuid
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  role_in_lab text := benchflow_private.lab_role(p_lab);
  local_now timestamp := timezone('America/Los_Angeles',now());
begin
  if actor is null or role_in_lab is null then raise exception 'Lab membership is required.'; end if;

  case p_action
  when 'publish' then
    if role_in_lab not in ('mentor','admin') then raise exception 'Mentor access is required.'; end if;
    if p_date is null or p_time is null or p_date+p_time<=local_now or p_time='24:00'::time then
      raise exception 'Choose a review date and time in the future.';
    end if;
    insert into benchflow_private.review_sessions(lab_id,mentor_id,session_date,starts_at)
    values(p_lab,actor,p_date,p_time)
    on conflict(lab_id,session_date,mentor_id) do nothing;
    if not found then raise exception 'You already opened a review slot on that date.'; end if;
  when 'book' then
    if role_in_lab<>'student' or not exists (
      select 1 from public.project_memberships pm
      where pm.project_id=p_project and pm.lab_id=p_lab and pm.user_id=actor
    ) then raise exception 'Choose a review session for your project group.'; end if;
    update benchflow_private.review_sessions s set project_id=p_project
    where s.id=p_id and s.lab_id=p_lab and s.project_id is null and s.session_date+s.starts_at>local_now
      and exists (select 1 from public.lab_memberships host where host.lab_id=p_lab and host.user_id=s.mentor_id
                  and host.role in ('mentor','admin'));
    if not found then raise exception 'That review slot is no longer available.'; end if;
  when 'cancel' then
    if role_in_lab<>'student' or not exists (
      select 1 from public.project_memberships pm
      where pm.project_id=p_project and pm.lab_id=p_lab and pm.user_id=actor
    ) then raise exception 'You can cancel only your group’s review session.'; end if;
    update benchflow_private.review_sessions s set project_id=null
    where s.id=p_id and s.lab_id=p_lab and s.project_id=p_project and s.session_date+s.starts_at>local_now;
    if not found then raise exception 'This booking can no longer be cancelled.'; end if;
  when 'remove' then
    if role_in_lab not in ('mentor','admin') then raise exception 'Mentor access is required.'; end if;
    delete from benchflow_private.review_sessions s
    where s.id=p_id and s.lab_id=p_lab and s.mentor_id=actor and s.project_id is null
      and s.session_date+s.starts_at>local_now;
    if not found then raise exception 'Only your own unbooked upcoming slots can be removed.'; end if;
  else raise exception 'Unknown review session action.';
  end case;
exception when unique_violation then
  raise exception 'Your group already has a review session on that date.';
end;
$$;

create function public.list_review_sessions(p_lab uuid)
returns table(id uuid, session_date date, starts_at time, mentor_name text, group_name text, status text, can_manage boolean)
language sql stable security invoker set search_path = '' as $$
  select * from benchflow_private.list_review_sessions(p_lab);
$$;
create function public.change_review_session(
  p_lab uuid,p_action text,p_id uuid default null,p_date date default null,
  p_time time default null,p_project uuid default null
)
returns void language sql security invoker set search_path = '' as $$
  select benchflow_private.change_review_session(p_lab,p_action,p_id,p_date,p_time,p_project);
$$;

revoke all on function benchflow_private.list_review_sessions(uuid),public.list_review_sessions(uuid)
  from public,anon,authenticated;
revoke all on function benchflow_private.change_review_session(uuid,text,uuid,date,time,uuid),
  public.change_review_session(uuid,text,uuid,date,time,uuid) from public,anon,authenticated;
grant execute on function benchflow_private.list_review_sessions(uuid),public.list_review_sessions(uuid) to authenticated;
grant execute on function benchflow_private.change_review_session(uuid,text,uuid,date,time,uuid),
  public.change_review_session(uuid,text,uuid,date,time,uuid) to authenticated;

commit;
