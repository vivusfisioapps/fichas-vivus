begin;
-- Fichas Vivus: the browser can read only its own therapist's records.
-- All session imports and profile approvals are server-side operations.
create schema if not exists app_private;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  role text not null check (role in ('admin', 'therapist')),
  therapist_name text,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  constraint therapist_has_name check (role <> 'therapist' or nullif(btrim(therapist_name), '') is not null)
);
create unique index profiles_active_therapist_name_key
  on public.profiles (lower(btrim(therapist_name)))
  where active and role = 'therapist';

create table public.sessions (
  id text primary key,
  code text not null unique,
  business_code text not null default '',
  contact_code text not null default '',
  patient_name text not null default '',
  service text not null default '',
  business_type text not null default '',
  kind text not null check (kind in ('avaliacao', 'sessao')),
  session_number integer,
  therapist_name text not null default '',
  therapist_uid uuid references public.profiles(id) on delete set null,
  starts_at_local text not null check (starts_at_local ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
  status text not null,
  eligible boolean not null default true,
  has_form boolean not null default false,
  source_synced_at timestamptz not null default now()
);
create index sessions_agenda_admin_idx on public.sessions (starts_at_local, id)
  where eligible and not has_form;
create index sessions_agenda_therapist_idx on public.sessions (therapist_uid, starts_at_local, id)
  where eligible and not has_form;

create table public.clinical_forms (
  session_id text primary key references public.sessions(id) on delete restrict,
  session_code text not null,
  therapist_uid uuid references public.profiles(id) on delete set null,
  therapist_name text not null,
  patient_name text not null,
  service text not null,
  starts_at_local text not null,
  type text not null check (type in ('avaliacao', 'sessao')),
  status text not null default 'em_edicao' check (status = 'em_edicao'),
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source_synced_at timestamptz
);
create index clinical_forms_owner_idx on public.clinical_forms (therapist_uid, starts_at_local desc, session_id);
create index clinical_forms_recent_idx on public.clinical_forms (starts_at_local desc, session_id);

create table public.sync_state (
  id text primary key check (id = 'current'),
  status text not null check (status in ('ok', 'error')),
  finished_at timestamptz not null default now(),
  source_rows integer,
  upcoming_sessions integer,
  changed_sessions integer,
  unmapped_therapists text[] not null default '{}',
  invalid_rows integer
);

-- The trigger fills all clinical metadata from the canonical session row.
create function app_private.prepare_clinical_form()
returns trigger language plpgsql security definer set search_path = '' as $$
declare source public.sessions%rowtype;
begin
  if tg_op = 'INSERT' then
    select * into source from public.sessions where id = new.session_id for update;
    if not found or not source.eligible or source.has_form then
      raise exception 'Session is no longer available';
    end if;
    if new.type <> source.kind then
      raise exception 'Form type differs from session type';
    end if;
    new.session_code := source.code;
    new.therapist_uid := source.therapist_uid;
    new.therapist_name := source.therapist_name;
    new.patient_name := source.patient_name;
    new.service := source.service;
    new.starts_at_local := source.starts_at_local;
    new.status := 'em_edicao';
    new.created_at := now();
  end if;
  if tg_op = 'INSERT' or new.content is distinct from old.content then
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger clinical_form_prepare before insert or update on public.clinical_forms
  for each row execute function app_private.prepare_clinical_form();

create function app_private.mark_session_has_form()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions set has_form = true where id = new.session_id;
  return null;
end;
$$;
create trigger clinical_form_created after insert on public.clinical_forms
  for each row execute function app_private.mark_session_has_form();

create function app_private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and active and role = 'admin'
  );
$$;
create function app_private.is_active_therapist()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and active and role = 'therapist'
  );
$$;
create function app_private.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and active
  );
$$;

revoke all on schema app_private from public;
revoke all on all functions in schema app_private from public;
grant usage on schema app_private to authenticated;
grant execute on function app_private.is_admin() to authenticated;
grant execute on function app_private.is_active_therapist() to authenticated;
grant execute on function app_private.is_active_user() to authenticated;

alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.clinical_forms enable row level security;
alter table public.sync_state enable row level security;

create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select app_private.is_admin()));
create policy sessions_read on public.sessions for select to authenticated
  using ((select app_private.is_admin()) or
    (therapist_uid = (select auth.uid()) and (select app_private.is_active_therapist())));
create policy forms_read on public.clinical_forms for select to authenticated
  using ((select app_private.is_admin()) or
    (therapist_uid = (select auth.uid()) and (select app_private.is_active_therapist())));
create policy forms_create on public.clinical_forms for insert to authenticated
  with check (exists (
    select 1 from public.sessions s
    where s.id = session_id and s.eligible and not s.has_form
      and ((select app_private.is_admin()) or
        (s.therapist_uid = (select auth.uid()) and (select app_private.is_active_therapist())))
  ));
create policy forms_edit on public.clinical_forms for update to authenticated
  using ((select app_private.is_admin()) or
    (therapist_uid = (select auth.uid()) and (select app_private.is_active_therapist())))
  with check ((select app_private.is_admin()) or
    (therapist_uid = (select auth.uid()) and (select app_private.is_active_therapist())));
create policy sync_state_read on public.sync_state for select to authenticated
  using ((select app_private.is_active_user()));

-- Column-level grants keep clinical ownership and session data server-managed.
revoke all on public.profiles, public.sessions, public.clinical_forms, public.sync_state from anon, authenticated;
grant select on public.profiles, public.sessions, public.clinical_forms, public.sync_state to authenticated;
grant insert (session_id, type, content) on public.clinical_forms to authenticated;
grant update (content) on public.clinical_forms to authenticated;

-- One server-side transaction applies a complete validated sheet snapshot.
-- Only the Edge Function's secret key (service_role) may call this RPC.
create function public.apply_session_sync(
  p_sessions jsonb, p_assignments jsonb, p_source_rows integer,
  p_invalid_rows integer, p_unmapped text[]
) returns integer language plpgsql security invoker set search_path = '' as $$
declare item jsonb; sid text; affected integer := 0; deleted_count integer;
begin
  if jsonb_typeof(p_sessions) <> 'array' or jsonb_typeof(p_assignments) <> 'object' or p_source_rows < 1 then
    raise exception 'Invalid synchronization payload';
  end if;

  for item in select value from jsonb_array_elements(p_sessions) loop
    sid := item->>'id';
    if sid is null or sid !~ '^[a-f0-9]{64}$' then raise exception 'Invalid session ID'; end if;
    insert into public.sessions (
      id, code, business_code, contact_code, patient_name, service,
      business_type, kind, session_number, therapist_name, therapist_uid,
      starts_at_local, status, eligible, has_form, source_synced_at
    ) values (
      sid, item->>'code', coalesce(item->>'businessCode',''),
      coalesce(item->>'contactCode',''), coalesce(item->>'patientName',''),
      coalesce(item->>'service',''), coalesce(item->>'businessType',''),
      item->>'kind', nullif(item->>'sessionNumber','')::integer,
      coalesce(item->>'therapistName',''), nullif(item->>'therapistUid','')::uuid,
      item->>'startsAtLocal', item->>'status', true, false, now()
    ) on conflict (id) do update set
      code = excluded.code, business_code = excluded.business_code,
      contact_code = excluded.contact_code, patient_name = excluded.patient_name,
      service = excluded.service, business_type = excluded.business_type,
      kind = excluded.kind, session_number = excluded.session_number,
      therapist_name = excluded.therapist_name, therapist_uid = excluded.therapist_uid,
      starts_at_local = excluded.starts_at_local, status = excluded.status,
      eligible = true, source_synced_at = now();
    affected := affected + 1;

    update public.clinical_forms f set
      session_code = s.code, therapist_uid = s.therapist_uid,
      therapist_name = s.therapist_name, patient_name = s.patient_name,
      service = s.service, starts_at_local = s.starts_at_local,
      source_synced_at = now()
    from public.sessions s where f.session_id = sid and s.id = sid
      and (f.session_code, f.therapist_uid, f.therapist_name, f.patient_name,
        f.service, f.starts_at_local) is distinct from
        (s.code, s.therapist_uid, s.therapist_name, s.patient_name,
        s.service, s.starts_at_local);
  end loop;

  -- Keep saved forms even when the source session was cancelled or removed.
  update public.sessions s set
    eligible = false, has_form = true,
    therapist_name = case when p_assignments ? s.id
      then coalesce(p_assignments->s.id->>'therapistName','') else s.therapist_name end,
    therapist_uid = case when p_assignments ? s.id
      then nullif(p_assignments->s.id->>'therapistUid','')::uuid else s.therapist_uid end,
    source_synced_at = now()
  where not exists (select 1 from jsonb_array_elements(p_sessions) e where e->>'id' = s.id)
    and exists (select 1 from public.clinical_forms f where f.session_id = s.id);

  update public.clinical_forms f set
    therapist_name = s.therapist_name, therapist_uid = s.therapist_uid,
    source_synced_at = now()
  from public.sessions s where f.session_id = s.id
    and (f.therapist_name, f.therapist_uid) is distinct from
      (s.therapist_name, s.therapist_uid);

  delete from public.sessions s
  where not exists (select 1 from jsonb_array_elements(p_sessions) e where e->>'id' = s.id)
    and not exists (select 1 from public.clinical_forms f where f.session_id = s.id);
  get diagnostics deleted_count = row_count;
  affected := affected + deleted_count;

  insert into public.sync_state (
    id, status, finished_at, source_rows, upcoming_sessions,
    changed_sessions, unmapped_therapists, invalid_rows
  ) values (
    'current', 'ok', now(), p_source_rows, jsonb_array_length(p_sessions),
    affected, coalesce(p_unmapped, '{}'), p_invalid_rows
  ) on conflict (id) do update set
    status = excluded.status, finished_at = excluded.finished_at,
    source_rows = excluded.source_rows, upcoming_sessions = excluded.upcoming_sessions,
    changed_sessions = excluded.changed_sessions,
    unmapped_therapists = excluded.unmapped_therapists,
    invalid_rows = excluded.invalid_rows;
  return affected;
end;
$$;
revoke all on function public.apply_session_sync(jsonb,jsonb,integer,integer,text[]) from public, anon, authenticated;
grant execute on function public.apply_session_sync(jsonb,jsonb,integer,integer,text[]) to service_role;
commit;
