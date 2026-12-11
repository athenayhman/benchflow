-- Run after applying the migration on a disposable local Supabase instance.
begin;
insert into auth.users(id,email) values
  ('40000000-0000-4000-8000-000000000001','student-qa@example.invalid'),
  ('40000000-0000-4000-8000-000000000002','mentor-qa@example.invalid'),
  ('40000000-0000-4000-8000-000000000003','other-qa@example.invalid');
insert into public.profiles(id,display_name) values ('40000000-0000-4000-8000-000000000001','Student Fixture')
on conflict (id) do update set display_name=excluded.display_name;
insert into public.laboratories(id,name) values ('40000000-0000-4000-8000-000000000004','BenchFlow isolated test');
insert into public.lab_memberships(lab_id,user_id,role) values
  ('40000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000001','student'),
  ('40000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000002','mentor'),
  ('40000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000003','student');

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
insert into public.projects(id,lab_id,title)
  values('40000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000004','Test project');
do $$
begin
  begin
    insert into public.projects(id,lab_id,title)
    values('40000000-0000-4000-8000-000000000007','40000000-0000-4000-8000-000000000004','Second student project');
  exception when raise_exception then
    if sqlerrm='This student already has a project in this lab' then return; end if;
    raise;
  end;
  raise exception 'Student unexpectedly created a second project';
end;
$$;
insert into public.project_records(id,project_id,lab_id,kind,data) values(
  '40000000-0000-4000-8000-000000000006','40000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000004','protocols',
  '{"title":"Test submission","status":"Submitted","start":"2026-12-10","sequence":true,"source":"Day 1: Review records\nDay 2: Check index","milestones":[{"title":"Review records","offset":0,"line":1},{"title":"Check index","offset":1,"line":2}]}'
);
do $$
begin
  if not exists (select 1 from public.projects where title='Test project') then raise exception 'Creator cannot read project'; end if;
  if exists(select 1 from public.project_records where kind='tasks') then raise exception 'Tasks published before review'; end if;
  begin
    perform public.review_protocol('40000000-0000-4000-8000-000000000006','Approved','');
  exception when raise_exception then
    if sqlerrm='Protocol unavailable for review' then return; end if;
    raise;
  end;
  raise exception 'Student unexpectedly approved protocol';
end;
$$;
insert into public.project_records(project_id,lab_id,kind,data) values(
  '40000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000004','reservations',
  '{"equipment":"Microplate reader","date":"2026-12-12","start":"10:00","end":"12:00"}'
);
do $$
begin
  begin
    insert into public.project_records(project_id,lab_id,kind,data) values(
      '40000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000004','reservations',
      '{"equipment":"Microplate reader","date":"2026-12-12","start":"11:00","end":"14:00"}'
    );
  exception when exclusion_violation then return;
  end;
  raise exception 'Equipment conflict accepted';
end;
$$;

insert into public.project_records(project_id,lab_id,kind,data) values(
  '40000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000004','material_labels',
  '{"materialId":"material-001","manufacturer":"Fixture supplier","product":"FICTIONAL-K1","formulation":"Test stock"}'
);
do $$
begin
  if not exists (select 1 from public.project_records where kind='material_labels' and data->>'product'='FICTIONAL-K1') then
    raise exception 'Project student cannot read newly saved stock label';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000003',true);
do $$
begin
  if exists(select 1 from public.culture_student_roster('40000000-0000-4000-8000-000000000004')) then raise exception 'Student can read mentor roster'; end if;
  if exists(select 1 from public.project_records where kind='material_labels' and data->>'product'='FICTIONAL-K1') then raise exception 'Unrelated student can read stock label'; end if;
  if exists(select 1 from public.projects where title='Test project') then raise exception 'Unrelated student can read project'; end if;
  if exists(select 1 from public.project_records where id='40000000-0000-4000-8000-000000000006') then raise exception 'Unrelated student can read submission'; end if;
end;
$$;

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
insert into public.projects(lab_id,title) values
  ('40000000-0000-4000-8000-000000000004','First mentor project'),
  ('40000000-0000-4000-8000-000000000004','Second mentor project');
select public.review_protocol('40000000-0000-4000-8000-000000000006','Approved','Reviewed logistics milestones.');

do $$
declare
  lab uuid := '40000000-0000-4000-8000-000000000004';
  project uuid := '40000000-0000-4000-8000-000000000005';
  student uuid := '40000000-0000-4000-8000-000000000001';
  unassigned uuid := '40000000-0000-4000-8000-000000000003';
begin
  if (select array_agg(student_id) from public.culture_student_roster(lab)) is distinct from array[student]
    or not exists (select 1 from public.culture_student_roster(lab) where project_id=project) then
    raise exception 'Mentor roster did not match project students';
  end if;
  insert into public.project_records(id,project_id,lab_id,kind,data)
  values ('40000000-0000-4000-8000-000000000008',project,lab,'samples','{"title":"Picker fixture"}');
  update public.project_records
  set data=data||jsonb_build_object('ownerUserId',student,'owner','Unverified label')
  where id='40000000-0000-4000-8000-000000000008';
  if not exists (select 1 from public.project_records where id='40000000-0000-4000-8000-000000000008'
    and data->>'ownerUserId'=student::text and data->>'owner'='Student Fixture') then
    raise exception 'Culture did not retain the selected student identity';
  end if;

  begin
    insert into public.project_records(project_id,lab_id,kind,data)
    values (project,lab,'samples',jsonb_build_object('title','Invalid assignment fixture','ownerUserId',unassigned));
  exception when raise_exception then
    if sqlerrm='Select a student assigned to this project' then return; end if;
    raise;
  end;
  raise exception 'Mentor assigned a culture to a student outside the project';
end;
$$;


select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
do $$
declare
  first_id uuid;
  second_id uuid;
  blocked boolean := false;
begin
  insert into public.project_records(id,project_id,lab_id,kind,data)
  values ('40000000-0000-4000-8000-000000000009','40000000-0000-4000-8000-000000000005',
    '40000000-0000-4000-8000-000000000004','samples','{"title":"Student culture fixture"}');
  if not exists (select 1 from public.project_records where id='40000000-0000-4000-8000-000000000009'
    and data->>'ownerUserId'=auth.uid()::text) then
    raise exception 'Student-created culture did not retain its owner';
  end if;
  begin
    update public.project_records set data=data-'ownerUserId'
    where id='40000000-0000-4000-8000-000000000009';
    raise exception 'Student changed a culture assignment';
  exception when raise_exception then
    if sqlerrm<>'Only lab mentors can reassign a culture' then raise; end if;
  end;
  select id into first_id from public.project_records where kind='tasks' and data->>'title'='Review records';
  select id into second_id from public.project_records where kind='tasks' and data->>'title'='Check index';
  if first_id is null or second_id is null then raise exception 'Approval failed to create both tasks'; end if;
  begin
    perform public.set_task_status(second_id,true);
  exception when raise_exception then
    if sqlerrm <> 'Complete the prerequisite first' then raise; end if;
    blocked := true;
  end;
  if not blocked then raise exception 'Dependency was bypassed'; end if;
  perform public.set_task_status(first_id,true);
  perform public.set_task_status(second_id,true);
  if not exists(select 1 from public.project_records where id=second_id and data->>'done'='true') then raise exception 'Task remained open'; end if;
end;
$$;
rollback;
