begin;

-- A closed form is prepared for the visit. Its PDF is kept in a separate,
-- private Storage bucket; the old document location is never reused.
alter table public.clinical_forms
  drop constraint if exists clinical_forms_status_check;
alter table public.clinical_forms
  add column if not exists pdf_path text,
  add column if not exists closed_at timestamptz,
  add column if not exists closed_by uuid;
alter table public.clinical_forms
  add constraint clinical_forms_status_check check (status in ('em_edicao', 'fechada')),
  add constraint clinical_forms_pdf_state_check check (
    (status = 'em_edicao' and pdf_path is null and closed_at is null and closed_by is null)
    or (status = 'fechada' and pdf_path is not null and closed_at is not null and closed_by is not null)
  );
create index clinical_forms_status_owner_idx
  on public.clinical_forms (status, therapist_uid, starts_at_local desc, session_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fichas-vivus-documentos', 'fichas-vivus-documentos', false, 10485760,
        array['application/pdf']::text[])
on conflict (id) do nothing;

do $$
begin
  if not exists (select 1 from storage.buckets
                 where id = 'fichas-vivus-documentos' and public = false) then
    raise exception 'The PDF bucket must be private';
  end if;
end;
$$;

-- Only the owner of the source form, or an active administrator, can place a
-- PDF in this path while the form is still being edited.
create policy fichas_pdf_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'fichas-vivus-documentos'
  and name ~ '^fechadas/v1/[a-f0-9]{64}/[a-f0-9-]{36}[.]pdf$'
  and exists (
    select 1 from public.clinical_forms f
    where f.session_id = split_part(name, '/', 3)
      and f.status = 'em_edicao'
      and ((select app_private.is_admin()) or
           (f.therapist_uid = (select auth.uid()) and
            (select app_private.is_active_therapist())))
  )
);

-- A closed document is downloadable only while the current account may read
-- its form. A draft owner may read an upload before closing or cleaning it up.
create policy fichas_pdf_read on storage.objects for select to authenticated
using (
  bucket_id = 'fichas-vivus-documentos'
  and name ~ '^fechadas/v1/[a-f0-9]{64}/[a-f0-9-]{36}[.]pdf$'
  and exists (
    select 1 from public.clinical_forms f
    where f.session_id = split_part(name, '/', 3)
      and (f.status = 'em_edicao' or f.pdf_path = name)
      and ((select app_private.is_admin()) or
           (f.therapist_uid = (select auth.uid()) and
            (select app_private.is_active_therapist())))
  )
);

-- Failed closes can remove their own temporary upload. Closed PDFs cannot be
-- replaced or deleted through the client.
create policy fichas_pdf_delete_draft on storage.objects for delete to authenticated
using (
  bucket_id = 'fichas-vivus-documentos'
  and exists (
    select 1 from public.clinical_forms f
    where f.session_id = split_part(name, '/', 3)
      and f.status = 'em_edicao'
      and ((select app_private.is_admin()) or
           (f.therapist_uid = (select auth.uid()) and
            (select app_private.is_active_therapist())))
  )
);

create function app_private.guard_clinical_form_close()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'fechada' then
    if (new.status, new.pdf_path, new.content) is distinct from
       (old.status, old.pdf_path, old.content) then
      raise exception 'A ficha fechada não pode ser alterada';
    end if;
    return new;
  end if;

  if new.status = 'em_edicao' then
    if new.pdf_path is not null or new.closed_at is not null or new.closed_by is not null then
      raise exception 'Uma ficha em edição não pode ter um PDF final';
    end if;
    return new;
  end if;

  if new.status <> 'fechada' or new.pdf_path is null or
     new.pdf_path !~ ('^fechadas/v1/' || new.session_id || '/[a-f0-9-]{36}[.]pdf$') or
     not exists (
       select 1 from storage.objects o
       where o.bucket_id = 'fichas-vivus-documentos' and o.name = new.pdf_path
     ) then
    raise exception 'PDF final inválido ou inexistente';
  end if;
  new.closed_at := now();
  new.closed_by := (select auth.uid());
  new.updated_at := now();
  return new;
end;
$$;

create trigger z_clinical_form_guard_close before update on public.clinical_forms
  for each row execute function app_private.guard_clinical_form_close();
revoke all on function app_private.guard_clinical_form_close() from public;

grant update (status, pdf_path) on public.clinical_forms to authenticated;

commit;
