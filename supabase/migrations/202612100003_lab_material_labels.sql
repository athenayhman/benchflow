begin;
alter table public.project_records
  drop constraint project_records_kind_check,
  add constraint project_records_kind_check check (kind in (
    'protocols','tasks','documents','sds','samples','reservations','deadlines',
    'expenses','budget','feedback','comments','literature','handoffs','material_labels'
  )),
  add constraint project_material_label_fields check (kind <> 'material_labels' or (
    coalesce(data->>'materialId','') ~ '^material-[0-9]{3}$'
    and coalesce(length(btrim(data->>'manufacturer')),0) between 1 and 140
    and coalesce(length(btrim(data->>'product')),0) between 1 and 70
    and coalesce(length(btrim(data->>'formulation')),0) between 1 and 130
  ));
create unique index project_material_label_unique on public.project_records(project_id,(data->>'materialId')) where kind = 'material_labels';
commit;
