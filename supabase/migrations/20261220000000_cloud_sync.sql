-- Optional, owner-isolated Cloud Sync for MyHandwriting.
-- This migration is intentionally independent from the local IndexedDB database.

create table if not exists public.sync_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'MyHandwriting',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sync_projects_owner_unique unique (owner_id),
  constraint sync_projects_id_owner_unique unique (id, owner_id)
);

create table if not exists public.sync_entities (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in (
    'glyphCatalog',
    'glyphSample',
    'compositionSample',
    'collectionSession',
    'renderProject',
    'fontProject'
  )),
  entity_id uuid not null,
  revision integer not null check (revision > 0),
  metadata jsonb,
  payload_path text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sync_entities_project_owner_fk
    foreign key (project_id, owner_id)
    references public.sync_projects(id, owner_id)
    on delete cascade,
  constraint sync_entities_unique_entity
    unique (project_id, entity_type, entity_id),
  constraint sync_entities_payload_path_owner
    check (
      payload_path is null
      or (
        split_part(payload_path, '/', 1) = owner_id::text
        and split_part(payload_path, '/', 2) = project_id::text
        and split_part(payload_path, '/', 3) = entity_id::text
      )
    )
);

create index if not exists sync_entities_project_updated_idx
  on public.sync_entities(project_id, updated_at desc);

create table if not exists public.sync_operations (
  operation_id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null,
  entity_type text not null check (entity_type in (
    'glyphCatalog',
    'glyphSample',
    'compositionSample',
    'collectionSession',
    'renderProject',
    'fontProject'
  )),
  entity_id uuid not null,
  operation text not null check (operation in ('create', 'update', 'delete')),
  base_revision integer not null check (base_revision >= 0),
  operation_fingerprint text not null,
  result_status text not null default 'processing'
    check (result_status in ('processing', 'applied', 'conflict')),
  server_revision integer,
  remote_metadata jsonb,
  remote_payload_path text,
  remote_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint sync_operations_project_owner_fk
    foreign key (project_id, owner_id)
    references public.sync_projects(id, owner_id)
    on delete cascade
);

create index if not exists sync_operations_owner_created_idx
  on public.sync_operations(owner_id, created_at desc);

alter table public.sync_projects enable row level security;
alter table public.sync_entities enable row level security;
alter table public.sync_operations enable row level security;

drop policy if exists "sync_projects_select_own" on public.sync_projects;
create policy "sync_projects_select_own"
  on public.sync_projects for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "sync_projects_insert_own" on public.sync_projects;
create policy "sync_projects_insert_own"
  on public.sync_projects for insert to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "sync_projects_update_own" on public.sync_projects;
create policy "sync_projects_update_own"
  on public.sync_projects for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "sync_projects_delete_own" on public.sync_projects;
create policy "sync_projects_delete_own"
  on public.sync_projects for delete to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "sync_entities_select_own" on public.sync_entities;
create policy "sync_entities_select_own"
  on public.sync_entities for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "sync_entities_insert_own" on public.sync_entities;
create policy "sync_entities_insert_own"
  on public.sync_entities for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.sync_projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists "sync_entities_update_own" on public.sync_entities;
create policy "sync_entities_update_own"
  on public.sync_entities for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.sync_projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists "sync_entities_delete_own" on public.sync_entities;
create policy "sync_entities_delete_own"
  on public.sync_entities for delete to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "sync_operations_select_own" on public.sync_operations;
create policy "sync_operations_select_own"
  on public.sync_operations for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "sync_operations_insert_own" on public.sync_operations;
create policy "sync_operations_insert_own"
  on public.sync_operations for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.sync_projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists "sync_operations_update_own" on public.sync_operations;
create policy "sync_operations_update_own"
  on public.sync_operations for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

grant select, insert, update, delete
  on public.sync_projects, public.sync_entities, public.sync_operations
  to authenticated;

create or replace function public.apply_cloud_sync_operation(
  p_operation_id uuid,
  p_project_id uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_operation text,
  p_base_revision integer,
  p_metadata jsonb,
  p_payload_path text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := (select auth.uid());
  v_operation public.sync_operations%rowtype;
  v_entity public.sync_entities%rowtype;
  v_current_revision integer := 0;
  v_next_revision integer;
begin
  if v_owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_entity_type not in (
    'glyphCatalog', 'glyphSample', 'compositionSample',
    'collectionSession', 'renderProject', 'fontProject'
  ) then
    raise exception 'Unsupported sync entity type' using errcode = '22023';
  end if;

  if p_operation not in ('create', 'update', 'delete') or p_base_revision < 0 then
    raise exception 'Invalid sync operation or base revision' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.sync_projects
    where id = p_project_id and owner_id = v_owner_id
  ) then
    raise exception 'Sync project not found' using errcode = '42501';
  end if;

  if p_payload_path is not null and (
    split_part(p_payload_path, '/', 1) <> v_owner_id::text
    or split_part(p_payload_path, '/', 2) <> p_project_id::text
    or split_part(p_payload_path, '/', 3) <> p_entity_id::text
  ) then
    raise exception 'Payload path is outside the owned project' using errcode = '42501';
  end if;

  insert into public.sync_operations (
    operation_id, owner_id, project_id, entity_type, entity_id,
    operation, base_revision, operation_fingerprint, result_status
  )
  values (
    p_operation_id, v_owner_id, p_project_id, p_entity_type, p_entity_id,
    p_operation, p_base_revision,
    md5(coalesce(p_metadata::text, 'null') || '|' || coalesce(p_payload_path, '')),
    'processing'
  )
  on conflict (operation_id) do nothing;

  select * into v_operation
  from public.sync_operations
  where operation_id = p_operation_id and owner_id = v_owner_id
  for update;

  if not found then
    raise exception 'Operation id is unavailable' using errcode = '42501';
  end if;

  if v_operation.project_id <> p_project_id
    or v_operation.entity_type <> p_entity_type
    or v_operation.entity_id <> p_entity_id
    or v_operation.operation <> p_operation
    or v_operation.base_revision <> p_base_revision
    or v_operation.operation_fingerprint <>
      md5(coalesce(p_metadata::text, 'null') || '|' || coalesce(p_payload_path, '')) then
    raise exception 'Operation id was reused with different input' using errcode = '22023';
  end if;

  if v_operation.result_status in ('applied', 'conflict') then
    return jsonb_build_object(
      'status', v_operation.result_status,
      'server_revision', v_operation.server_revision,
      'remote_metadata', v_operation.remote_metadata,
      'remote_payload_path', v_operation.remote_payload_path,
      'remote_deleted_at', v_operation.remote_deleted_at
    );
  end if;

  select * into v_entity
  from public.sync_entities
  where project_id = p_project_id
    and entity_type = p_entity_type
    and entity_id = p_entity_id
    and owner_id = v_owner_id
  for update;

  if found then
    v_current_revision := v_entity.revision;
  end if;

  if v_current_revision <> p_base_revision then
    update public.sync_operations
    set result_status = 'conflict',
        server_revision = v_current_revision,
        remote_metadata = v_entity.metadata,
        remote_payload_path = v_entity.payload_path,
        remote_deleted_at = v_entity.deleted_at,
        completed_at = now()
    where operation_id = p_operation_id and owner_id = v_owner_id;

    return jsonb_build_object(
      'status', 'conflict',
      'server_revision', v_current_revision,
      'remote_metadata', v_entity.metadata,
      'remote_payload_path', v_entity.payload_path,
      'remote_deleted_at', v_entity.deleted_at
    );
  end if;

  v_next_revision := v_current_revision + 1;

  insert into public.sync_entities (
    project_id, owner_id, entity_type, entity_id, revision,
    metadata, payload_path, deleted_at, updated_at
  )
  values (
    p_project_id, v_owner_id, p_entity_type, p_entity_id, v_next_revision,
    p_metadata, case when p_operation = 'delete' then null else p_payload_path end,
    case when p_operation = 'delete' then now() else null end,
    now()
  )
  on conflict (project_id, entity_type, entity_id)
  do update set
    revision = excluded.revision,
    metadata = excluded.metadata,
    payload_path = excluded.payload_path,
    deleted_at = excluded.deleted_at,
    updated_at = now()
  where public.sync_entities.owner_id = v_owner_id;

  update public.sync_operations
  set result_status = 'applied',
      server_revision = v_next_revision,
      remote_metadata = p_metadata,
      remote_payload_path = case when p_operation = 'delete' then null else p_payload_path end,
      remote_deleted_at = case when p_operation = 'delete' then now() else null end,
      completed_at = now()
  where operation_id = p_operation_id and owner_id = v_owner_id;

  return jsonb_build_object(
    'status', 'applied',
    'server_revision', v_next_revision,
    'remote_metadata', p_metadata,
    'remote_payload_path', case when p_operation = 'delete' then null else p_payload_path end,
    'remote_deleted_at', case when p_operation = 'delete' then now() else null end
  );
end;
$$;

revoke all on function public.apply_cloud_sync_operation(
  uuid, uuid, text, uuid, text, integer, jsonb, text
) from public, anon;
grant execute on function public.apply_cloud_sync_operation(
  uuid, uuid, text, uuid, text, integer, jsonb, text
) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'myhandwriting-sync',
  'myhandwriting-sync',
  false,
  8388608,
  array['application/json']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 8388608,
  allowed_mime_types = array['application/json'];

alter table storage.objects enable row level security;

drop policy if exists "myhandwriting_sync_select_own" on storage.objects;
create policy "myhandwriting_sync_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'myhandwriting-sync'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "myhandwriting_sync_insert_own" on storage.objects;
create policy "myhandwriting_sync_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'myhandwriting-sync'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "myhandwriting_sync_update_own" on storage.objects;
create policy "myhandwriting_sync_update_own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'myhandwriting-sync'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'myhandwriting-sync'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "myhandwriting_sync_delete_own" on storage.objects;
create policy "myhandwriting_sync_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'myhandwriting-sync'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
