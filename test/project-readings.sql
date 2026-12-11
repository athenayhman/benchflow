-- Run after the migrations. All test fixtures are rolled back.
begin;
insert into auth.users(id,email) values
 ('80000000-0000-4000-8000-000000000001','reading-student@example.invalid'),
 ('80000000-0000-4000-8000-000000000002','reading-mentor@example.invalid'),
 ('80000000-0000-4000-8000-000000000003','reading-other@example.invalid');
insert into public.laboratories(id,name) values ('80000000-0000-4000-8000-000000000004','Review library test lab');
insert into public.lab_memberships(lab_id,user_id,role) values
 ('80000000-0000-4000-8000-000000000004','80000000-0000-4000-8000-000000000001','student'),
 ('80000000-0000-4000-8000-000000000004','80000000-0000-4000-8000-000000000002','mentor'),
 ('80000000-0000-4000-8000-000000000004','80000000-0000-4000-8000-000000000003','student');
insert into public.profiles(id,display_name) values ('80000000-0000-4000-8000-000000000001','Order Student')
on conflict(id) do update set display_name=excluded.display_name;
insert into public.projects(id,lab_id,title,created_by) values
 ('80000000-0000-4000-8000-000000000005','80000000-0000-4000-8000-000000000004','Review library test project','80000000-0000-4000-8000-000000000001');
set local role authenticated;
do $$
declare
  lab uuid := '80000000-0000-4000-8000-000000000004';
  project uuid := '80000000-0000-4000-8000-000000000005';
  article uuid;
begin
  perform set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000002',true);
  insert into public.project_records(lab_id,project_id,kind,data)
    values(lab,project,'review_readings','{"title":"Article for review","url":"https://example.com/article","notes":"Read the abstract."}')
    returning id into article;
  insert into public.project_records(lab_id,project_id,kind,data)
    values(lab,project,'review_readings','{"title":"A note for the meeting","notes":"Bring a summary."}');
  perform set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
  if (select count(*) from public.project_records where project_id=project and kind='review_readings')<>2 then
    raise exception 'Student could not read both review library items';
  end if;
  begin
    insert into public.project_records(lab_id,project_id,kind,data)
      values(lab,project,'review_readings','{"title":"Unapproved entry","notes":"Test"}');
    raise exception 'Student shared a mentor reading';
  exception when raise_exception then
    if sqlerrm<>'Mentor access is required to share project readings.' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000003',true);
  if exists(select 1 from public.project_records where id=article) then raise exception 'Unrelated student saw the shared article'; end if;
end;
$$;
rollback;
