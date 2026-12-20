-- Migration 8 of 8: final self-checks. Changes nothing; aborts the deployment if the privilege model is wrong.

begin;

do $$
declare
  v_table text;
  v_proc record;
  v_rpcs text[] := array[
    'is_admin', 'is_approved_pharmacist', 'update_my_profile', 'admin_update_pharmacist_profile',
    'approve_pharmacist', 'reject_pharmacist', 'deactivate_pharmacist', 'reactivate_pharmacist',
    'create_provider', 'update_provider', 'activate_provider', 'deactivate_provider',
    'soft_delete_provider', 'restore_provider', 'replace_provider_delivery_areas', 'list_eligible_providers',
    'create_offer', 'update_offer', 'set_offer_stock', 'set_offer_availability', 'remove_offer',
    'list_eligible_offers', 'create_order', 'confirm_order', 'complete_order', 'reject_order',
    'cancel_order', 'admin_list_orders_by_provider', 'admin_list_orders_by_pharmacist'
  ];
  v_found text[] := '{}';
begin
  foreach v_table in array array[
    'profiles', 'providers', 'products', 'active_ingredients',
    'provider_delivery_areas', 'product_offers', 'orders', 'order_items'
  ] loop
    if not (select c.relrowsecurity from pg_class c where c.oid = format('public.%I', v_table)::regclass) then
      raise exception 'Verification failed: RLS is not enabled on public.%', v_table;
    end if;
    if has_table_privilege('anon', format('public.%I', v_table), 'select, insert, update, delete, truncate, references, trigger')
       or has_any_column_privilege('anon', format('public.%I', v_table), 'select, insert, update, references') then
      raise exception 'Verification failed: anon has privileges on public.%', v_table;
    end if;
    if has_table_privilege('authenticated', format('public.%I', v_table), 'insert, update, delete, truncate, references, trigger')
       or has_any_column_privilege('authenticated', format('public.%I', v_table), 'insert, update, references') then
      raise exception 'Verification failed: authenticated has write privileges on public.%', v_table;
    end if;
    if not has_table_privilege('authenticated', format('public.%I', v_table), 'select') then
      raise exception 'Verification failed: authenticated cannot read public.%', v_table;
    end if;
  end loop;

  foreach v_table in array array['egypt_governorates', 'egypt_cities', 'egypt_areas'] loop
    if not has_table_privilege('anon', format('public.%I', v_table), 'select')
       or not has_table_privilege('authenticated', format('public.%I', v_table), 'select') then
      raise exception 'Verification failed: public.% must be readable by anon and authenticated', v_table;
    end if;
    if has_table_privilege('anon', format('public.%I', v_table), 'insert, update, delete, truncate')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'insert, update, delete, truncate')
       or has_any_column_privilege('anon', format('public.%I', v_table), 'insert, update')
       or has_any_column_privilege('authenticated', format('public.%I', v_table), 'insert, update') then
      raise exception 'Verification failed: client roles can write public.%', v_table;
    end if;
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = v_table and policyname = v_table || '_select_public'
    ) then
      raise exception 'Verification failed: policy missing on public.%', v_table;
    end if;
  end loop;

  for v_proc in
    select p.oid, p.proname, p.prosecdef, p.proconfig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and (p.proname like 'medsupply\_%' or p.proname = any (v_rpcs))
  loop
    v_found := v_found || v_proc.proname;

    if has_function_privilege('anon', v_proc.oid, 'execute') then
      raise exception 'Verification failed: anon can execute public.%', v_proc.proname;
    end if;

    if v_proc.proname = any (v_rpcs) or v_proc.proname = 'medsupply_canon' then
      if not has_function_privilege('authenticated', v_proc.oid, 'execute') then
        raise exception 'Verification failed: authenticated cannot execute public.%', v_proc.proname;
      end if;
    elsif has_function_privilege('authenticated', v_proc.oid, 'execute') then
      raise exception 'Verification failed: authenticated can execute internal function public.%', v_proc.proname;
    end if;

    if v_proc.prosecdef and not exists (
      select 1 from unnest(coalesce(v_proc.proconfig, '{}')) c where c like 'search_path=%'
    ) then
      raise exception 'Verification failed: SECURITY DEFINER function public.% has no fixed search_path', v_proc.proname;
    end if;
  end loop;

  foreach v_table in array v_rpcs loop
    if not (v_table = any (v_found)) then
      raise exception 'Verification failed: function public.% is missing', v_table;
    end if;
  end loop;

  -- Delete protection must be present on the history-bearing tables.
  foreach v_table in array array['profiles', 'providers', 'products', 'active_ingredients', 'orders', 'order_items'] loop
    if not exists (
      select 1 from pg_trigger t
      where t.tgrelid = format('public.%I', v_table)::regclass and t.tgname = v_table || '_no_delete' and not t.tgisinternal
    ) then
      raise exception 'Verification failed: delete protection trigger missing on public.%', v_table;
    end if;
  end loop;

  if not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.order_items'::regclass and c.conname = 'order_items_offer_fkey'
      and c.contype = 'f' and c.confdeltype = 'r'
  ) then
    raise exception 'Verification failed: order_items -> product_offers foreign key is missing or not RESTRICT';
  end if;

  if exists (
    select 1 from pg_constraint c
    where c.contype = 'f' and c.confdeltype = 'c'
      and c.conrelid in (
        select oid from pg_class where relnamespace = 'public'::regnamespace
          and relname in ('profiles', 'providers', 'products', 'active_ingredients',
                          'provider_delivery_areas', 'product_offers', 'orders', 'order_items')
      )
  ) then
    raise exception 'Verification failed: a CASCADE foreign key exists on a new table';
  end if;
end $$;

commit;
