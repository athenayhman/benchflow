-- All test fixtures are rolled back.
begin;
insert into auth.users(id,email) values
 ('90000000-0000-4000-8000-000000000001','culture-owner@example.invalid'),
 ('90000000-0000-4000-8000-000000000002','culture-mentor@example.invalid'),
 ('90000000-0000-4000-8000-000000000003','culture-peer@example.invalid');
insert into public.laboratories(id,name) values ('90000000-0000-4000-8000-000000000004','Culture lifecycle test lab');
insert into public.lab_memberships(lab_id,user_id,role) values
 ('90000000-0000-4000-8000-000000000004','90000000-0000-4000-8000-000000000001','student'),
 ('90000000-0000-4000-8000-000000000004','90000000-0000-4000-8000-000000000002','mentor'),
 ('90000000-0000-4000-8000-000000000004','90000000-0000-4000-8000-000000000003','student');
insert into public.profiles(id,display_name) values ('90000000-0000-4000-8000-000000000001','Culture Student')
on conflict(id) do update set display_name=excluded.display_name;
insert into public.projects(id,lab_id,title,created_by) values
 ('90000000-0000-4000-8000-000000000005','90000000-0000-4000-8000-000000000004','Culture lifecycle test project','90000000-0000-4000-8000-000000000001');
insert into public.project_memberships(lab_id,project_id,user_id) values
 ('90000000-0000-4000-8000-000000000004','90000000-0000-4000-8000-000000000005','90000000-0000-4000-8000-000000000003');
set local role authenticated;
do $$
declare
 lab uuid := '90000000-0000-4000-8000-000000000004';
 project uuid := '90000000-0000-4000-8000-000000000005';
 owner_id uuid := '90000000-0000-4000-8000-000000000001';
 mentor_id uuid := '90000000-0000-4000-8000-000000000002';
 peer_id uuid := '90000000-0000-4000-8000-000000000003';
 culture uuid;
 ended timestamptz;
begin
 perform set_config('request.jwt.claim.sub',mentor_id::text,true);
 insert into public.project_records(lab_id,project_id,kind,data)
 values(lab,project,'samples',jsonb_build_object('title','Culture one','ownerUserId',owner_id))
 returning id into culture;
 insert into public.project_records(lab_id,project_id,kind,data)
 values(lab,project,'samples',jsonb_build_object('title','Culture two','ownerUserId',owner_id));
 perform set_config('request.jwt.claim.sub',peer_id::text,true);
 begin
   perform public.end_culture(culture);
   raise exception 'Another student ended a culture';
 exception when raise_exception then
   if sqlerrm<>'Only the assigned student or a lab mentor can end this culture.' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 ended := public.end_culture(culture);
 if ended is null or public.end_culture(culture) is distinct from ended then
   raise exception 'Culture end was not idempotent';
 end if;
 if not exists(select 1 from public.project_records where id=culture and data->>'title'='Culture one'
   and data->>'owner'='Culture Student' and (data->>'endedAt')::timestamptz=ended) then
   raise exception 'Ended record did not retain its history or account name';
 end if;
 perform set_config('request.jwt.claim.sub',mentor_id::text,true);
 begin
   update public.project_records set data=data-'endedAt' where id=culture;
   raise exception 'Direct edit removed the culture end';
 exception when raise_exception then
   if sqlerrm<>'This culture has ended.' then raise; end if;
 end;
end;
$$;
rollback;
