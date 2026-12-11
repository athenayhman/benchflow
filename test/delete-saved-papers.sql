-- Fixtures are isolated and rolled back.
begin;
insert into auth.users(id,email) values
 ('92000000-0000-4000-8000-000000000001','paper-owner@example.invalid'),
 ('92000000-0000-4000-8000-000000000002','paper-mentor@example.invalid'),
 ('92000000-0000-4000-8000-000000000003','paper-peer@example.invalid');
insert into public.laboratories(id,name) values ('92000000-0000-4000-8000-000000000004','Saved paper test lab');
insert into public.lab_memberships(lab_id,user_id,role) values
 ('92000000-0000-4000-8000-000000000004','92000000-0000-4000-8000-000000000001','student'),
 ('92000000-0000-4000-8000-000000000004','92000000-0000-4000-8000-000000000002','mentor'),
 ('92000000-0000-4000-8000-000000000004','92000000-0000-4000-8000-000000000003','student');
insert into public.projects(id,lab_id,title,created_by) values
 ('92000000-0000-4000-8000-000000000005','92000000-0000-4000-8000-000000000004','Paper removal test project','92000000-0000-4000-8000-000000000001');
insert into public.project_memberships(lab_id,project_id,user_id) values
 ('92000000-0000-4000-8000-000000000004','92000000-0000-4000-8000-000000000005','92000000-0000-4000-8000-000000000003');
set local role authenticated;
do $$
declare
 lab uuid := '92000000-0000-4000-8000-000000000004';
 project uuid := '92000000-0000-4000-8000-000000000005';
 owner_id uuid := '92000000-0000-4000-8000-000000000001';
 mentor_id uuid := '92000000-0000-4000-8000-000000000002';
 peer_id uuid := '92000000-0000-4000-8000-000000000003';
 file_path text := '92000000-0000-4000-8000-000000000005/92000000-0000-8000-8000-000000000006';
 paper uuid;
 second_paper uuid;
 standalone uuid;
begin
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 insert into storage.objects(bucket_id,name,owner_id) values('benchflow-documents',file_path,owner_id::text);
 insert into public.project_records(lab_id,project_id,kind,data)
 values(lab,project,'literature',jsonb_build_object('title','PDF to remove','attachment',jsonb_build_object('path',file_path)))
 returning id into paper;
 insert into public.project_records(lab_id,project_id,kind,data)
 values(lab,project,'literature','{"title":"Second saved paper","url":"https://example.com/paper"}')
 returning id into second_paper;

 perform set_config('request.jwt.claim.sub',peer_id::text,true);
 insert into public.project_records(lab_id,project_id,kind,data)
 values(lab,project,'comments',jsonb_build_object('title','Peer note','targetId',paper,'readingNote',true));
 begin
   perform public.remove_saved_paper(paper);
   raise exception 'A peer deleted someone else’s paper';
 exception when raise_exception then
   if sqlerrm<>'Only the person who added this paper or a mentor can delete it.' then raise; end if;
 end;

 perform set_config('request.jwt.claim.sub',mentor_id::text,true);
 perform public.remove_saved_paper(paper);
 if exists(select 1 from public.project_records where id=paper or data->>'targetId'=paper::text)
   or not exists(select 1 from public.project_records where id=second_paper)
   or not exists(select 1 from public.pending_paper_uploads(lab) p where p.path=file_path)
   or not benchflow_private.paper_cleanup_access(file_path,true) then
   raise exception 'Removing a paper did not isolate the deletion and queue its PDF';
 end if;
 insert into public.project_records(lab_id,project_id,kind,data)
 values(lab,project,'review_readings','{"title":"Note to keep","notes":"Keep this standalone note."}')
 returning id into standalone;
 begin
   perform public.remove_saved_paper(standalone);
   raise exception 'A standalone note was removed as a paper';
 exception when raise_exception then
   if sqlerrm<>'Only the person who added this paper or a mentor can delete it.' then raise; end if;
 end;

 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 if exists(select 1 from storage.objects where name=file_path) then raise exception 'Removed PDF was still readable by a project peer'; end if;
 begin
   insert into public.project_records(lab_id,project_id,kind,data)
   values(lab,project,'comments',jsonb_build_object('title','Late note','targetId',paper,'readingNote',true));
   raise exception 'A note was created for a deleted paper';
 exception when raise_exception then
   if sqlerrm<>'This paper is no longer in the project library.' then raise; end if;
 end;
 perform public.remove_saved_paper(second_paper);
 if exists(select 1 from public.project_records where id=second_paper) then raise exception 'Owner could not delete their paper'; end if;
end;
$$;
rollback;
