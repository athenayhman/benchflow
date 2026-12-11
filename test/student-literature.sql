-- All fixtures roll back.
begin;
insert into auth.users(id,email) values
 ('91000000-0000-4000-8000-000000000001','roster-student@example.invalid'),
 ('91000000-0000-4000-8000-000000000002','roster-mentor@example.invalid'),
 ('91000000-0000-4000-8000-000000000003','roster-unassigned@example.invalid');
insert into public.laboratories(id,name) values ('91000000-0000-4000-8000-000000000004','Student roster test lab');
insert into public.lab_memberships(lab_id,user_id,role) values
 ('91000000-0000-4000-8000-000000000004','91000000-0000-4000-8000-000000000001','student'),
 ('91000000-0000-4000-8000-000000000004','91000000-0000-4000-8000-000000000002','mentor'),
 ('91000000-0000-4000-8000-000000000004','91000000-0000-4000-8000-000000000003','student');
insert into public.projects(id,lab_id,title,created_by) values
 ('91000000-0000-4000-8000-000000000005','91000000-0000-4000-8000-000000000004','Literature project','91000000-0000-4000-8000-000000000001');

set local role authenticated;
do $$
declare
 lab uuid := '91000000-0000-4000-8000-000000000004';
 mentor uuid := '91000000-0000-4000-8000-000000000002';
 student uuid := '91000000-0000-4000-8000-000000000001';
 unassigned uuid := '91000000-0000-4000-8000-000000000003';
 project uuid := '91000000-0000-4000-8000-000000000005';
 path text := '91000000-0000-4000-8000-000000000005/91000000-0000-8000-8000-000000000006';
 paper uuid;
begin
 perform set_config('request.jwt.claim.sub',mentor::text,true);
 if (select count(*) from public.student_roster(lab))<>2
   or not exists(select 1 from public.student_roster(lab) r where r.student_id=student and r.project_id=project)
   or not exists(select 1 from public.student_roster(lab) r where r.student_id=unassigned and r.project_id is null)
 then raise exception 'Mentor roster did not include both assigned and unassigned students'; end if;

 perform set_config('request.jwt.claim.sub',student::text,true);
 if exists(select 1 from public.student_roster(lab)) then raise exception 'Student could read the mentor roster'; end if;
 insert into storage.objects(bucket_id,name,owner_id) values('benchflow-documents',path,student::text);
 insert into public.project_records(lab_id,project_id,kind,data)
 values(lab,project,'literature',jsonb_build_object('title','Shared paper','attachment',jsonb_build_object('path',path)))
 returning id into paper;
 begin
   delete from storage.objects where name=path;
 exception when insufficient_privilege then
   -- Hosted Supabase also blocks direct deletion from its Storage tables.
   if sqlerrm not like 'Direct deletion from storage tables is not allowed.%' then raise; end if;
 end;
 if not exists(select 1 from storage.objects where name=path) then raise exception 'A referenced PDF was deleted'; end if;

 perform set_config('request.jwt.claim.sub',unassigned::text,true);
 if exists(select 1 from public.project_records where id=paper) or exists(select 1 from storage.objects where name=path) then
   raise exception 'An unrelated student could read the paper or PDF';
 end if;
 perform set_config('request.jwt.claim.sub',mentor::text,true);
 if not exists(select 1 from storage.objects where name=path) then raise exception 'Mentor cannot retrieve the shared PDF'; end if;
 insert into public.project_records(lab_id,project_id,kind,data)
 values(lab,project,'comments',jsonb_build_object('title','Mentor feedback note','targetId',paper));
 perform set_config('request.jwt.claim.sub',student::text,true);
 if not exists(select 1 from public.project_records where kind='comments' and data->>'targetId'=paper::text) then
   raise exception 'The student cannot read the mentor note';
 end if;
end;
$$;
rollback;
