do $$
declare
  v_bucket_public boolean;
  v_invoker boolean;
  v_storage_rls boolean;
  v_expected text[] := array['sync_projects', 'sync_entities', 'sync_operations'];
  v_table text;
begin
  foreach v_table in array v_expected loop
    if not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = v_table
        and c.relrowsecurity
    ) then
      raise exception 'RLS is not enabled on public.%', v_table;
    end if;
  end loop;

  if (
    select count(*)
    from pg_policies
    where schemaname = 'public'
      and tablename in ('sync_projects', 'sync_entities', 'sync_operations')
      and roles @> array['authenticated']::name[]
      and (
        coalesce(qual, '') like '%auth.uid%'
        or coalesce(with_check, '') like '%auth.uid%'
      )
  ) < 11 then
    raise exception 'Expected owner-scoped authenticated policies are missing.';
  end if;

  select public into v_bucket_public
  from storage.buckets
  where id = 'myhandwriting-sync';

  if v_bucket_public is distinct from false then
    raise exception 'The Cloud Sync bucket must exist and remain private.';
  end if;

  select c.relrowsecurity into v_storage_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'storage'
    and c.relname = 'objects';

  if v_storage_rls is distinct from true then
    raise exception 'RLS must be enabled on storage.objects.';
  end if;

  select not p.prosecdef into v_invoker
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'apply_cloud_sync_operation';

  if v_invoker is distinct from true then
    raise exception 'apply_cloud_sync_operation must be SECURITY INVOKER.';
  end if;

  if (
    select count(*)
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname like 'myhandwriting_sync_%'
  ) <> 4 then
    raise exception 'Expected four owner-scoped Storage object policies.';
  end if;
end;
$$;
