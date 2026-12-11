begin;
create table benchflow_private.coach_quota (
  user_id uuid primary key references auth.users(id) on delete cascade,
  hour_started timestamptz not null,
  requests integer not null check (requests between 1 and 12)
);
create function public.claim_coach_request(p_project uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  current_hour timestamptz := date_trunc('hour',now());
  result integer;
begin
  if caller is null or not benchflow_private.can_read_project(p_project) then
    raise exception 'Project unavailable';
  end if;
  insert into benchflow_private.coach_quota as quota (user_id,hour_started,requests)
    values(caller,current_hour,1)
  on conflict(user_id) do update
    set hour_started=excluded.hour_started,
        requests=case when quota.hour_started=excluded.hour_started then quota.requests+1 else 1 end
    where quota.hour_started<>excluded.hour_started or quota.requests<12
  returning requests into result;
  return result is not null;
end;
$$;
revoke all on function public.claim_coach_request(uuid) from public, anon;
grant execute on function public.claim_coach_request(uuid) to authenticated;
commit;
