-- Optional, explicit seed for a disposable Supabase project.
-- Create these accounts in Auth first: demo-student@example.com, demo-mentor@example.com, demo-admin@example.com.
begin;
do $$
declare
  lab uuid := '2fdb811c-0ffc-4ddc-9d84-67bd3e298730';
  project uuid := '944ae87e-fb18-42c8-8527-c3bd30a48683';
  student uuid;
  mentor uuid;
  admin uuid;
begin
  select id into student from auth.users where email='demo-student@example.com';
  select id into mentor from auth.users where email='demo-mentor@example.com';
  select id into admin from auth.users where email='demo-admin@example.com';
  if student is null or mentor is null or admin is null then raise exception 'Create all three demonstration accounts before seeding'; end if;
  if exists(select 1 from public.laboratories where id=lab) then return; end if;
  insert into public.laboratories(id,name) values(lab,'Meridian Research Lab (fictional demo)');
  insert into public.lab_memberships(lab_id,user_id,role) values(lab,student,'student'),(lab,mentor,'mentor'),(lab,admin,'admin');
  insert into public.projects(id,lab_id,created_by,title,data)
  values(project,lab,student,'Targeted Therapy Literature Study',
    '{"status":"Active","color":"teal","label":"Biotechnology","description":"Fictional review of published findings and archived records."}');
  insert into public.project_records(project_id,lab_id,created_by,kind,data)
    values
      (project,lab,student,'tasks',jsonb_build_object('title','Review archive index','date',current_date,'type','Review','done',false)),
      (project,lab,student,'tasks',jsonb_build_object('title','Confirm SDS product details','date',current_date-1,'type','Safety','done',false)),
      (project,lab,student,'protocols',jsonb_build_object(
        'title','Literature study coordination plan','start',current_date+1,'status','Submitted','sequence',true,
        'source',E'Day 1: Confirm archive checklist\nDay 2: Review index with mentor',
        'milestones','[{"title":"Confirm archive checklist","offset":0,"line":1},{"title":"Review index with mentor","offset":1,"line":2}]'::jsonb
      )),
      (project,lab,student,'documents','{"title":"Literature study research plan","kind":"Plan","status":"Draft","sections":{"Research question":"Which comparison criteria can be applied consistently across publications?"},"revisions":[]}'),
      (project,lab,mentor,'feedback',jsonb_build_object('title','Bring your comparison criteria to the next check-in.','author','Demo mentor','date',current_date)),
      (project,lab,student,'sds','{"title":"Sodium chloride","manufacturer":"MilliporeSigma","product":"S7653","cas":"7647-14-5","formulation":"Solid","url":"https://www.sigmaaldrich.com/US/en/sds/sigma/s7653","status":"Needs review"}'),
      (project,lab,student,'reservations',jsonb_build_object('equipment','Microplate reader','date',current_date+1,'start','10:00','end','11:00')),
      (project,lab,student,'deadlines',jsonb_build_object('title','Science fair abstract','kind','Competition','date',current_date+7)),
      (project,lab,admin,'budget','{"amount":5000}');
end;
$$;
commit;
