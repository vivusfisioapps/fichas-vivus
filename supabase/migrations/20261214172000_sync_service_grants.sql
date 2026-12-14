begin;
-- The sync function runs as Supabase's server-only service_role.
-- Keep browser roles limited to the RLS grants in the initial migration.
grant select on public.profiles to service_role;
grant select, insert, update, delete on public.sessions to service_role;
grant select, update on public.clinical_forms to service_role;
grant select, insert, update on public.sync_state to service_role;
commit;
