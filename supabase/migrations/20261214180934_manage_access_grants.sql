begin;

-- Account creation runs only in the authenticated admin Edge Function.
grant insert on public.profiles to service_role;

commit;
