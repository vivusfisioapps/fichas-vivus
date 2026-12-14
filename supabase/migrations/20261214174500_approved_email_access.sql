begin;

-- Match the confirmed Auth email to the approved profile email on every data request.
-- A change to the Auth email does not carry clinical access to the new address.
create or replace function app_private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = (select auth.uid()) and p.active and p.role = 'admin'
      and lower(btrim(p.email)) = lower(btrim(u.email))
  );
$$;

create or replace function app_private.is_active_therapist()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = (select auth.uid()) and p.active and p.role = 'therapist'
      and lower(btrim(p.email)) = lower(btrim(u.email))
  );
$$;

create or replace function app_private.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = (select auth.uid()) and p.active
      and lower(btrim(p.email)) = lower(btrim(u.email))
  );
$$;

alter policy profiles_read on public.profiles using (
  (id = (select auth.uid()) and (select app_private.is_active_user()))
  or (select app_private.is_admin())
);

commit;
