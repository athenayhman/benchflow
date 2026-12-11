begin;

alter table public.project_records drop constraint project_material_label_fields;
update public.project_records
set data=jsonb_set(data,'{materialId}',
  to_jsonb(regexp_replace(data->>'materialId','^[a-z]+-','material-')))
where kind in ('material_labels','sds')
  and data->>'materialId' ~ '^[a-z]+-[0-9]{3}$'
  and data->>'materialId' !~ '^material-';
alter table public.project_records add constraint project_material_label_fields check (
  kind <> 'material_labels' or (
    coalesce(data->>'materialId','') ~ '^material-[0-9]{3}$'
    and coalesce(length(btrim(data->>'manufacturer')),0) between 1 and 140
    and coalesce(length(btrim(data->>'product')),0) between 1 and 70
    and coalesce(length(btrim(data->>'formulation')),0) between 1 and 130
  )
);

commit;
