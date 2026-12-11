-- Run after the migrations. All test fixtures are rolled back.
begin;
insert into auth.users(id,email) values
 ('70000000-0000-4000-8000-000000000001','order-student@example.invalid'),
 ('70000000-0000-4000-8000-000000000002','order-mentor@example.invalid'),
 ('70000000-0000-4000-8000-000000000003','order-other@example.invalid');
insert into public.laboratories(id,name) values ('70000000-0000-4000-8000-000000000004','Order request test lab');
insert into public.lab_memberships(lab_id,user_id,role) values
 ('70000000-0000-4000-8000-000000000004','70000000-0000-4000-8000-000000000001','student'),
 ('70000000-0000-4000-8000-000000000004','70000000-0000-4000-8000-000000000002','mentor'),
 ('70000000-0000-4000-8000-000000000004','70000000-0000-4000-8000-000000000003','student');
insert into public.profiles(id,display_name) values ('70000000-0000-4000-8000-000000000001','Order Student')
on conflict(id) do update set display_name=excluded.display_name;
insert into public.projects(id,lab_id,title,created_by) values
 ('70000000-0000-4000-8000-000000000005','70000000-0000-4000-8000-000000000004','Order test project','70000000-0000-4000-8000-000000000001');
set local role authenticated;
do $$
declare
  lab uuid := '70000000-0000-4000-8000-000000000004';
  project uuid := '70000000-0000-4000-8000-000000000005';
  request_id uuid;
begin
  perform set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
  insert into public.project_records(lab_id,project_id,kind,data)
    values(lab,project,'order_requests','{"title":"Two boxes of gloves","status":"Reviewed","requester":"Someone else"}')
    returning id into request_id;
  if not exists(select 1 from public.project_records where id=request_id and data->>'status'='Requested'
    and data->>'requester'='Order Student') then raise exception 'Order requester or initial status is invalid'; end if;
  begin
    update public.project_records set data=data||'{"status":"Reviewed"}' where id=request_id;
    raise exception 'Student marked an order reviewed';
  exception when raise_exception then
    if sqlerrm<>'Mentor access is required to review an order request.' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000003',true);
  if exists(select 1 from public.project_records where id=request_id) then raise exception 'Unrelated student saw request'; end if;
  perform set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);
  update public.project_records set data=data||'{"status":"Reviewed"}' where id=request_id;
  if not exists(select 1 from public.project_records where id=request_id and data->>'status'='Reviewed') then
    raise exception 'Mentor could not review the request';
  end if;
end;
$$;
rollback;
