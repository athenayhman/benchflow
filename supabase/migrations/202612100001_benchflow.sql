begin;

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;
create schema benchflow_private;
revoke all on schema benchflow_private from public;
grant usage on schema benchflow_private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 100)
);
create table public.laboratories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  created_at timestamptz not null default now()
);
create table public.lab_memberships (
  lab_id uuid not null references public.laboratories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('student','mentor','admin')),
  primary key (lab_id,user_id)
);
create index lab_memberships_user_idx on public.lab_memberships(user_id);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.laboratories(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 120),
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 5000),
  created_at timestamptz not null default now(),
  unique(id,lab_id)
);
create index projects_lab_idx on public.projects(lab_id,created_at);

create table public.project_memberships (
  project_id uuid not null,
  lab_id uuid not null,
  user_id uuid not null,
  primary key(project_id,user_id),
  foreign key(project_id,lab_id) references public.projects(id,lab_id) on delete cascade,
  foreign key(lab_id,user_id) references public.lab_memberships(lab_id,user_id) on delete cascade
);
create index project_memberships_user_idx on public.project_memberships(user_id,project_id);

create table public.project_records (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  lab_id uuid not null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  kind text not null check (kind in (
    'protocols','tasks','documents','sds','samples','reservations','deadlines',
    'expenses','budget','feedback','comments','literature','handoffs'
  )),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2200000),
  booking_equipment text,
  booking_slot tsrange,
  created_at timestamptz not null default now(),
  foreign key(project_id,lab_id) references public.projects(id,lab_id) on delete cascade,
  constraint equipment_time_no_overlap exclude using gist (
    lab_id with =, booking_equipment with =, booking_slot with &&
  ) where (kind = 'reservations')
);
create index project_records_lab_idx on public.project_records(lab_id,created_at);
create index project_records_project_idx on public.project_records(project_id,kind);
create unique index one_budget_per_project on public.project_records(project_id) where kind = 'budget';
create unique index unique_sample_identifier on public.project_records(project_id,lower(data->>'identifier')) where kind = 'samples';
create unique index one_open_handoff_per_task on public.project_records(project_id,(data->>'taskId')) where kind = 'handoffs' and data->>'status' = 'Open';
create index task_dependency_idx on public.project_records(project_id,(data->>'dependsOn')) where kind = 'tasks';

create function benchflow_private.lab_role(p_lab uuid)
returns text language sql stable security definer set search_path = '' as $$
  select role from public.lab_memberships where lab_id = p_lab and user_id = (select auth.uid());
$$;
create function benchflow_private.is_reviewer(p_lab uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(benchflow_private.lab_role(p_lab) in ('mentor','admin'),false);
$$;
create function benchflow_private.can_read_project(p_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    where p.id=p_project and (
      benchflow_private.is_reviewer(p.lab_id) or exists (
        select 1 from public.project_memberships m
        where m.project_id=p.id and m.user_id=(select auth.uid())
      )
    )
  );
$$;
create function benchflow_private.storage_project(p_name text)
returns uuid language sql immutable set search_path = '' as $$
  select case when split_part(p_name,'/',1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then split_part(p_name,'/',1)::uuid else null end;
$$;
revoke all on all functions in schema benchflow_private from public;
grant execute on function benchflow_private.lab_role(uuid), benchflow_private.is_reviewer(uuid),
  benchflow_private.can_read_project(uuid), benchflow_private.storage_project(text) to authenticated;

alter table public.profiles enable row level security;
alter table public.laboratories enable row level security;
alter table public.lab_memberships enable row level security;
alter table public.projects enable row level security;
alter table public.project_memberships enable row level security;
alter table public.project_records enable row level security;

revoke all on public.profiles, public.laboratories, public.lab_memberships, public.projects, public.project_memberships, public.project_records from public, anon, authenticated;
grant select on public.laboratories, public.lab_memberships, public.project_memberships to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert(id,lab_id,title,data) on public.projects to authenticated;
grant select, insert(id,project_id,lab_id,kind,data), update(id,project_id,lab_id,kind,data) on public.project_records to authenticated;

create policy self_profile on public.profiles for all to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));
create policy read_my_labs on public.laboratories for select to authenticated using (benchflow_private.lab_role(id) is not null);
create policy read_memberships on public.lab_memberships for select to authenticated using (user_id=(select auth.uid()) or benchflow_private.is_reviewer(lab_id));
create policy read_project_memberships on public.project_memberships for select to authenticated using (user_id=(select auth.uid()) or benchflow_private.is_reviewer(lab_id));
create policy read_projects on public.projects for select to authenticated using (benchflow_private.can_read_project(id));
create policy create_project on public.projects for insert to authenticated with check (
  created_by=(select auth.uid()) and benchflow_private.lab_role(lab_id) is not null
);
create function benchflow_private.add_creator_membership()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null then
    insert into public.project_memberships(project_id,lab_id,user_id)
    values(new.id,new.lab_id,new.created_by);
  end if;
  return new;
end;
$$;
revoke all on function benchflow_private.add_creator_membership() from public;
create trigger project_creator_membership after insert on public.projects
for each row execute function benchflow_private.add_creator_membership();

create policy read_records on public.project_records for select to authenticated using (
  benchflow_private.can_read_project(project_id)
  and (kind not in ('budget','expenses') or benchflow_private.lab_role(lab_id)='admin')
);
create policy create_records on public.project_records for insert to authenticated with check (
  created_by=(select auth.uid()) and benchflow_private.can_read_project(project_id)
  and (kind not in ('budget','expenses') or benchflow_private.lab_role(lab_id)='admin')
  and (kind<>'feedback' or benchflow_private.is_reviewer(lab_id))
);
create policy update_records on public.project_records for update to authenticated using (
  benchflow_private.can_read_project(project_id)
  and (created_by=(select auth.uid()) or benchflow_private.is_reviewer(lab_id))
  and (kind not in ('budget','expenses') or benchflow_private.lab_role(lab_id)='admin')
) with check (
  benchflow_private.can_read_project(project_id)
  and (created_by=(select auth.uid()) or benchflow_private.is_reviewer(lab_id))
  and (kind not in ('budget','expenses') or benchflow_private.lab_role(lab_id)='admin')
);

create function benchflow_private.validate_record()
returns trigger language plpgsql set search_path = '' as $$
declare
  reviewer boolean := benchflow_private.is_reviewer(new.lab_id);
  direct_user boolean := current_user in ('authenticated','anon');
  status_new text := new.data->>'status';
  status_old text;
  items jsonb;
  m jsonb;
  d date;
  start_time time;
  end_time time;
begin
  if tg_op='UPDATE' then
    status_old := old.data->>'status';
    if (old.id,old.project_id,old.lab_id,old.kind,old.created_by) is distinct from (new.id,new.project_id,new.lab_id,new.kind,new.created_by) then
      raise exception 'Record identity cannot change';
    end if;
  end if;
  if new.kind in ('protocols','tasks','documents','sds','samples','deadlines','expenses','feedback','comments','literature','handoffs')
    and (coalesce(length(btrim(new.data->>'title')),0)=0 or length(new.data->>'title')>1500) then
    raise exception 'A valid title is required';
  end if;
  if new.data ? 'attachment' and
     coalesce(new.data #>> '{attachment,path}','') !~ ('^'||new.project_id::text||'/[0-9a-f-]{36}$') then
    raise exception 'Attachment must belong to the project';
  end if;

  case new.kind
    when 'protocols' then
      if coalesce(status_new,'') not in ('Submitted','Approved','Changes requested') then
        raise exception 'Invalid protocol status';
      end if;
      if direct_user and (tg_op<>'INSERT' or status_new<>'Submitted') then
        raise exception 'Use the mentor protocol review action';
      end if;
      d := (new.data->>'start')::date;
      items := new.data->'milestones';
      if d is null or coalesce(length(new.data->>'source'),0) not between 1 and 12000
        or coalesce(jsonb_typeof(items),'') <> 'array' then raise exception 'Protocol is missing schedule fields'; end if;
      if jsonb_array_length(items) not between 1 and 40 then raise exception 'Submit 1–40 milestones'; end if;
      for m in select x from jsonb_array_elements(items) as t(x) loop
        if coalesce(length(btrim(m->>'title')),0) not between 1 and 180
          or coalesce(m->>'offset','') !~ '^[0-9]{1,3}$' or (m->>'offset')::int not between 0 and 365
          or coalesce(m->>'line','') !~ '^[1-9][0-9]{0,4}$' then raise exception 'Invalid milestone'; end if;
      end loop;
    when 'tasks' then
      if (new.data->>'date')::date is null or coalesce(jsonb_typeof(new.data->'done'),'') <> 'boolean' then
        raise exception 'Task requires a date and completion state';
      end if;
      if direct_user and (tg_op<>'INSERT' or new.data ?| array['protocolId','dependsOn','completedAt','completedBy'] or new.data->>'done' <> 'false') then
        raise exception 'Use the task completion action';
      end if;
    when 'documents' then
      if coalesce(status_new,'') not in ('Draft','Submitted','Approved','Changes requested')
        or coalesce(new.data->>'kind','') not in ('Plan','Report') or coalesce(jsonb_typeof(new.data->'sections'),'') <> 'object'
        then raise exception 'Invalid research document'; end if;
      if tg_op='INSERT' then
        if status_new <> 'Draft' or new.data ? 'feedback' then raise exception 'New documents start as drafts'; end if;
      elsif status_old='Submitted' then
        if not reviewer or status_new not in ('Approved','Changes requested') or
          (old.data - array['status','feedback']) <> (new.data - array['status','feedback']) then
          raise exception 'Only reviewers can decide on a submitted document';
        end if;
      elsif status_old='Approved' or status_new not in ('Draft','Submitted')
        or new.data->>'kind'<>old.data->>'kind' or (old.data->'feedback') is distinct from (new.data->'feedback') then
        raise exception 'Invalid document revision';
      end if;
    when 'sds' then
      if tg_op='INSERT' then
        if status_new is distinct from 'Needs review' or new.data ?| array['verifiedBy','verifiedAt'] then
          raise exception 'New SDS records must be reviewed';
        end if;
        if coalesce(new.data->>'url','') !~ '^https://' and not (new.data?'attachment') then raise exception 'Official SDS required'; end if;
        if coalesce(length(btrim(new.data->>'manufacturer')),0)=0 or coalesce(length(btrim(new.data->>'product')),0)=0
          or coalesce(length(btrim(new.data->>'formulation')),0)=0 then raise exception 'SDS product details are required'; end if;
      elsif not reviewer or status_old is distinct from 'Needs review' or status_new is distinct from 'Verified'
        or (new.data->>'revision')::date is null
        or (old.data - array['status','revision','verifiedBy','verifiedAt']) <> (new.data - array['status','revision','verifiedBy','verifiedAt']) then
        raise exception 'Only mentors can verify an unchanged SDS record';
      else
        new.data := new.data || jsonb_build_object('verifiedBy',(select auth.jwt())->>'email','verifiedAt',now());
      end if;
    when 'reservations' then
      new.booking_equipment := lower(btrim(new.data->>'equipment'));
      d := (new.data->>'date')::date;
      start_time := (new.data->>'start')::time;
      end_time := (new.data->>'end')::time;
      if new.booking_equipment is null or new.booking_equipment not in ('microplate reader','shared imaging station','rotary evaporator','shared workstation')
        or d is null or start_time is null or end_time is null or start_time>=end_time then
        raise exception 'Invalid booking time or equipment';
      end if;
      new.booking_slot := tsrange(d+start_time,d+end_time,'[)');
    when 'deadlines' then
      if (new.data->>'date')::date is null then raise exception 'A due date is required'; end if;
    when 'budget','expenses' then
      if coalesce((new.data->>'amount')::numeric,-1) not between 0 and 1000000000 then raise exception 'Invalid amount'; end if;
    when 'handoffs' then
      if tg_op='INSERT' then
        if status_new is distinct from 'Open' or new.data ? 'response' or not exists (
          select 1 from public.project_records t where t.id::text=new.data->>'taskId' and t.kind='tasks'
            and t.project_id=new.project_id and t.data->>'done'='false'
        ) then raise exception 'Select an outstanding task'; end if;
        new.data := new.data || jsonb_build_object('requester',(select auth.jwt())->>'email');
      elsif not reviewer or status_old is distinct from 'Open' or status_new is distinct from 'Reviewed'
        or (old.data - array['status','response','reviewedAt']) <> (new.data - array['status','response','reviewedAt']) then
        raise exception 'Only a mentor can review this request';
      end if;
    when 'feedback','comments' then
      if new.kind='feedback' and direct_user and not reviewer then raise exception 'Mentor access is required'; end if;
      if direct_user then new.data := new.data || jsonb_build_object('author',(select auth.jwt())->>'email'); end if;
    else null;
  end case;
  return new;
end;
$$;
revoke all on function benchflow_private.validate_record() from public;
create trigger enforce_record before insert or update on public.project_records
for each row execute function benchflow_private.validate_record();

create function public.review_protocol(p_id uuid,p_status text,p_feedback text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.project_records%rowtype;
  milestone jsonb;
  previous_id uuid;
  task_id uuid;
begin
  if p_status is null or p_status not in ('Approved','Changes requested') then raise exception 'Invalid review decision'; end if;
  select * into p from public.project_records
    where id=p_id and kind='protocols' and benchflow_private.is_reviewer(lab_id) for update;
  if not found then raise exception 'Protocol unavailable for review'; end if;
  if p.data->>'status' is distinct from 'Submitted' then raise exception 'Protocol is no longer awaiting review'; end if;
  update public.project_records
    set data=data || jsonb_build_object('status',p_status,'feedback',left(coalesce(p_feedback,''),2000),'reviewedBy',auth.uid(),'reviewedAt',now())
    where id=p.id;
  if p_status='Approved' then
    for milestone in
      select x from jsonb_array_elements(p.data->'milestones') as t(x)
      order by (x->>'offset')::int,(x->>'line')::int
    loop
      insert into public.project_records(project_id,lab_id,kind,data)
      values(p.project_id,p.lab_id,'tasks',jsonb_strip_nulls(jsonb_build_object(
        'title',milestone->>'title',
        'date',(p.data->>'start')::date + (milestone->>'offset')::int,
        'type','Review','done',false,'protocolId',p.id,'dependsOn',case when p.data->>'sequence'='true' then previous_id end,
        'source',(p.data->>'title') || ' · line ' || (milestone->>'line')
      ))) returning id into task_id;
      previous_id := task_id;
    end loop;
  end if;
end;
$$;
revoke all on function public.review_protocol(uuid,text,text) from public, anon;
grant execute on function public.review_protocol(uuid,text,text) to authenticated;

create function public.set_task_status(p_id uuid,p_done boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.project_records%rowtype;
  p_ref uuid;
begin
  if p_done is null then raise exception 'Provide a task completion state'; end if;
  select project_id into p_ref from public.project_records
    where id=p_id and kind='tasks' and benchflow_private.can_read_project(project_id);
  if not found then raise exception 'Task unavailable'; end if;
  -- Lock the project to serialize all dependency checks in the same project.
  perform 1 from public.projects where id=p_ref for update;
  select * into t from public.project_records
    where id=p_id and kind='tasks' and benchflow_private.can_read_project(project_id) for update;
  if not found then raise exception 'Task unavailable'; end if;
  if (t.data->>'done')::boolean=p_done then return; end if;
  if p_done and t.data?'dependsOn' and not exists (
    select 1 from public.project_records r where r.project_id=t.project_id and r.kind='tasks'
      and r.id=(t.data->>'dependsOn')::uuid and r.data->>'done'='true'
  ) then raise exception 'Complete the prerequisite first'; end if;
  if not p_done and exists (
    select 1 from public.project_records r where r.project_id=t.project_id and r.kind='tasks'
      and r.data->>'dependsOn'=t.id::text and r.data->>'done'='true'
  ) then raise exception 'Reopen dependent tasks first'; end if;
  update public.project_records
    set data=data || jsonb_build_object('done',p_done,'completedAt',case when p_done then now() end,
      'completedBy',case when p_done then auth.uid() end)
    where id=t.id;
end;
$$;
revoke all on function public.set_task_status(uuid,boolean) from public, anon;
grant execute on function public.set_task_status(uuid,boolean) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('benchflow-documents','benchflow-documents',false,10000000,array[
  'application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel',
  'text/plain','text/csv','image/png','image/jpeg','image/webp','application/octet-stream'
]);
create policy benchflow_read_attachments on storage.objects for select to authenticated using (
  bucket_id='benchflow-documents' and benchflow_private.can_read_project(benchflow_private.storage_project(name))
);
create policy benchflow_upload_attachments on storage.objects for insert to authenticated with check (
  bucket_id='benchflow-documents'
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
  and benchflow_private.can_read_project(benchflow_private.storage_project(name))
);

alter publication supabase_realtime add table public.projects, public.project_records;
commit;
