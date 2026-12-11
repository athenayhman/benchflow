-- This test rolls back all fixture data.
begin;
insert into auth.users(id,email) values
  ('60000000-0000-4000-8000-000000000001','review-mentor@example.invalid'),
  ('60000000-0000-4000-8000-000000000002','review-first@example.invalid'),
  ('60000000-0000-4000-8000-000000000003','review-second@example.invalid');
insert into public.laboratories(id,name) values ('60000000-0000-4000-8000-000000000004','Review session fixtures');
insert into public.lab_memberships(lab_id,user_id,role) values
  ('60000000-0000-4000-8000-000000000004','60000000-0000-4000-8000-000000000001','mentor'),
  ('60000000-0000-4000-8000-000000000004','60000000-0000-4000-8000-000000000002','student'),
  ('60000000-0000-4000-8000-000000000004','60000000-0000-4000-8000-000000000003','student');
insert into public.projects(id,lab_id,title,created_by) values
  ('60000000-0000-4000-8000-000000000005','60000000-0000-4000-8000-000000000004','Review group A','60000000-0000-4000-8000-000000000002'),
  ('60000000-0000-4000-8000-000000000006','60000000-0000-4000-8000-000000000004','Review group B','60000000-0000-4000-8000-000000000003');

set local role authenticated;
do $$
declare
  lab uuid := '60000000-0000-4000-8000-000000000004';
  mentor uuid := '60000000-0000-4000-8000-000000000001';
  student_a uuid := '60000000-0000-4000-8000-000000000002';
  student_b uuid := '60000000-0000-4000-8000-000000000003';
  group_a uuid := '60000000-0000-4000-8000-000000000005';
  group_b uuid := '60000000-0000-4000-8000-000000000006';
  slot uuid;
begin
  perform set_config('request.jwt.claim.sub',mentor::text,true);
  perform public.change_review_session(lab,'publish',p_date=>current_date+2,p_time=>'15:30');
  select id into strict slot from public.list_review_sessions(lab) where status='open' and can_manage;

  perform set_config('request.jwt.claim.sub',student_a::text,true);
  begin
    perform public.change_review_session(lab,'publish',p_date=>current_date+3,p_time=>'15:30');
    raise exception 'Student published a review slot';
  exception when raise_exception then
    if sqlerrm<>'Mentor access is required.' then raise; end if;
  end;
  begin
    perform public.change_review_session(lab,'book',slot,p_project=>group_b);
    raise exception 'Student booked for another group';
  exception when raise_exception then
    if sqlerrm<>'Choose a review session for your project group.' then raise; end if;
  end;
  perform public.change_review_session(lab,'book',slot,p_project=>group_a);
  if not exists(select 1 from public.list_review_sessions(lab) where id=slot and status='mine' and group_name='Review group A') then
    raise exception 'Student cannot read their booking';
  end if;

  perform set_config('request.jwt.claim.sub',student_b::text,true);
  if not exists(select 1 from public.list_review_sessions(lab) where id=slot and status='booked' and group_name is null) then
    raise exception 'Student could see the other group or availability was incorrect';
  end if;
  begin
    perform public.change_review_session(lab,'book',slot,p_project=>group_b);
    raise exception 'Slot was double-booked';
  exception when raise_exception then
    if sqlerrm<>'That review slot is no longer available.' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub',mentor::text,true);
  if not exists(select 1 from public.list_review_sessions(lab) where id=slot and group_name='Review group A') then
    raise exception 'Mentor cannot see the booked group';
  end if;

  perform set_config('request.jwt.claim.sub',student_a::text,true);
  perform public.change_review_session(lab,'cancel',slot,p_project=>group_a);
  perform set_config('request.jwt.claim.sub',student_b::text,true);
  perform public.change_review_session(lab,'book',slot,p_project=>group_b);
  if not exists(select 1 from public.list_review_sessions(lab) where id=slot and status='mine') then
    raise exception 'Cancelled slot did not become available';
  end if;
  perform set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000010',true);
  if exists(select 1 from public.list_review_sessions(lab)) then raise exception 'Nonmember viewed review slots'; end if;
end;
$$;
rollback;
