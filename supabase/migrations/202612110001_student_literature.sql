begin;

create function benchflow_private.student_roster(p_lab uuid)
returns table(student_id uuid, student_name text, student_email text, project_id uuid)
language sql stable security definer set search_path = '' as $$
  select membership.user_id,
    coalesce(nullif(btrim(profile.display_name),''),nullif(split_part(account.email,'@',1),''),'Student'),
    account.email::text,project.project_id
  from public.lab_memberships membership
  join auth.users account on account.id=membership.user_id
  left join public.profiles profile on profile.id=membership.user_id
  left join lateral (
    select pm.project_id
    from public.project_memberships pm join public.projects p on p.id=pm.project_id
    where pm.lab_id=membership.lab_id and pm.user_id=membership.user_id
    order by p.created_at,p.id limit 1
  ) project on true
  where membership.lab_id=p_lab and membership.role='student' and benchflow_private.is_reviewer(p_lab)
  order by 2,1;
$$;

create function public.student_roster(p_lab uuid)
returns table(student_id uuid, student_name text, student_email text, project_id uuid)
language sql stable security invoker set search_path = '' as $$
  select * from benchflow_private.student_roster(p_lab);
$$;
revoke all on function public.student_roster(uuid),benchflow_private.student_roster(uuid) from public,anon,authenticated;
grant execute on function public.student_roster(uuid),benchflow_private.student_roster(uuid) to authenticated;

-- The library uses version-8 UUIDs to identify its temporary upload objects.
create policy benchflow_cleanup_unattached_reading on storage.objects for delete to authenticated using (
  bucket_id='benchflow-documents'
  and name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and owner_id=(select auth.uid())::text
  and benchflow_private.can_read_project(benchflow_private.storage_project(name))
  and not exists (
    select 1 from public.project_records r
    where r.project_id=benchflow_private.storage_project(name)
      and r.data->'attachment'->>'path'=storage.objects.name
  )
);

commit;
