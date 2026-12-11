begin;

create table benchflow_private.paper_upload_cleanup (
  path text primary key,
  lab_id uuid not null,
  project_id uuid not null,
  removed_by uuid references auth.users(id) on delete set null,
  foreign key(project_id,lab_id) references public.projects(id,lab_id) on delete cascade
);
alter table benchflow_private.paper_upload_cleanup enable row level security;
revoke all on benchflow_private.paper_upload_cleanup from public,anon,authenticated;
create index paper_upload_cleanup_lab_idx on benchflow_private.paper_upload_cleanup(lab_id);

create function benchflow_private.remove_saved_paper(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  paper public.project_records%rowtype;
  file_path text;
begin
  if actor is null then raise exception 'Sign in to delete a saved paper.'; end if;
  select r.* into paper
  from public.project_records r
  where r.id=p_id and (
    r.kind='literature' or (r.kind='review_readings' and coalesce(r.data->>'url','') ~ '^https://')
  )
  and benchflow_private.can_read_project(r.project_id)
  and (r.created_by=actor or benchflow_private.is_reviewer(r.lab_id))
  for update;
  if not found then raise exception 'Only the person who added this paper or a mentor can delete it.'; end if;

  delete from public.project_records r
  where r.kind='comments' and r.project_id=paper.project_id and r.data->>'targetId'=paper.id::text;
  delete from public.project_records where id=paper.id;

  file_path := paper.data #>> '{attachment,path}';
  if file_path ~ ('^'||paper.project_id::text||'/[0-9a-f-]{36}$')
    and not exists (
      select 1 from public.project_records r where r.project_id=paper.project_id and r.data #>> '{attachment,path}'=file_path
    )
    and exists (
      select 1 from storage.objects o where o.bucket_id='benchflow-documents' and o.name=file_path
    )
  then
    insert into benchflow_private.paper_upload_cleanup(path,lab_id,project_id,removed_by)
    values(file_path,paper.lab_id,paper.project_id,actor) on conflict do nothing;
  end if;
end;
$$;

create function benchflow_private.paper_cleanup_access(p_path text, p_deleting boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((
    select auth.uid() is not null and benchflow_private.can_read_project(c.project_id)
      and (c.removed_by=auth.uid() or benchflow_private.is_reviewer(c.lab_id))
      and (not p_deleting or not exists (
        select 1 from public.project_records r where r.project_id=c.project_id and r.data #>> '{attachment,path}'=c.path
      ))
    from benchflow_private.paper_upload_cleanup c where c.path=p_path
  ),not p_deleting);
$$;

create policy benchflow_reading_pending_access on storage.objects as restrictive for select to authenticated
using (bucket_id<>'benchflow-documents' or benchflow_private.paper_cleanup_access(name,false));

create policy benchflow_delete_removed_paper_pdf on storage.objects for delete to authenticated
using (bucket_id='benchflow-documents' and benchflow_private.paper_cleanup_access(name,true));

create function benchflow_private.pending_paper_uploads(p_lab uuid)
returns table(path text) language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or benchflow_private.lab_role(p_lab) is null then return; end if;
  delete from benchflow_private.paper_upload_cleanup c
  where c.lab_id=p_lab and benchflow_private.paper_cleanup_access(c.path,false)
    and not exists (select 1 from storage.objects o where o.bucket_id='benchflow-documents' and o.name=c.path);
  return query select c.path from benchflow_private.paper_upload_cleanup c
    where c.lab_id=p_lab and benchflow_private.paper_cleanup_access(c.path,true)
    order by c.path limit 50;
end;
$$;

create function benchflow_private.validate_reading_note_target()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.project_records r
  where r.id=(new.data->>'targetId')::uuid and r.project_id=new.project_id
    and r.kind in ('literature','review_readings')
    and (auth.uid() is null or benchflow_private.can_read_project(r.project_id))
  for key share;
  if not found then raise exception 'This paper is no longer in the project library.'; end if;
  return new;
end;
$$;
revoke all on function benchflow_private.validate_reading_note_target() from public,anon,authenticated;
create trigger validate_reading_note_target before insert or update on public.project_records
for each row when (new.kind='comments' and new.data->>'readingNote'='true')
execute function benchflow_private.validate_reading_note_target();

create function public.remove_saved_paper(p_id uuid)
returns void language sql security invoker set search_path='' as $$
  select benchflow_private.remove_saved_paper(p_id);
$$;
create function public.pending_paper_uploads(p_lab uuid)
returns table(path text) language sql security invoker set search_path='' as $$
  select * from benchflow_private.pending_paper_uploads(p_lab);
$$;

revoke all on function public.remove_saved_paper(uuid),benchflow_private.remove_saved_paper(uuid),
  public.pending_paper_uploads(uuid),benchflow_private.pending_paper_uploads(uuid),
  benchflow_private.paper_cleanup_access(text,boolean) from public,anon,authenticated;
grant execute on function public.remove_saved_paper(uuid),benchflow_private.remove_saved_paper(uuid),
  public.pending_paper_uploads(uuid),benchflow_private.pending_paper_uploads(uuid),
  benchflow_private.paper_cleanup_access(text,boolean) to authenticated;

commit;
