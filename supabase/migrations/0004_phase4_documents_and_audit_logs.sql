-- Fase 4: Manajemen Dokumen (`documents`) dan Audit Log (`audit_logs`)
-- Dapat dijalankan melalui Supabase Dashboard SQL Editor (New Query) atau Supabase CLI.

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.folders (id) on delete restrict,
  name text not null check (char_length(btrim(name)) >= 1),
  original_filename text not null check (char_length(btrim(original_filename)) >= 1),
  description text,
  drive_file_id text unique,
  mime_type text not null check (char_length(btrim(mime_type)) >= 3),
  file_extension text not null check (char_length(btrim(file_extension)) >= 2),
  file_size_bytes bigint not null check (file_size_bytes >= 0),
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  status text not null default 'active' check (
    status in ('active', 'archived', 'upload_failed')
  ),
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_drive_file_required_chk check (
    status = 'upload_failed' or drive_file_id is not null
  )
);

create index if not exists documents_folder_status_created_idx
  on public.documents (folder_id, status, created_at desc);

create index if not exists documents_status_created_idx
  on public.documents (status, created_at desc);

create index if not exists documents_uploaded_by_idx
  on public.documents (uploaded_by);

create index if not exists documents_name_lower_idx
  on public.documents (lower(name));

drop trigger if exists set_documents_updated_at on public.documents;
create trigger set_documents_updated_at
  before update on public.documents
  for each row
  execute function public.handle_updated_at();

-- Lindungi kolom metadata teknis yang tidak boleh dimodifikasi langsung oleh client
create or replace function public.protect_documents_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' or auth.uid() is null then
    return new;
  end if;

  if (
    new.uploaded_by is distinct from old.uploaded_by
    or new.drive_file_id is distinct from old.drive_file_id
    or new.mime_type is distinct from old.mime_type
    or new.file_extension is distinct from old.file_extension
    or new.file_size_bytes is distinct from old.file_size_bytes
    or new.original_filename is distinct from old.original_filename
  ) then
    raise exception 'Forbidden: atribut teknis file dokumen tidak dapat diubah langsung.';
  end if;

  if old.status = 'upload_failed' and not public.is_active_admin() then
    raise exception 'Forbidden: hanya Admin yang dapat menindaklanjuti dokumen gagal unggah.';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_documents_integrity_trigger on public.documents;
create trigger protect_documents_integrity_trigger
  before update on public.documents
  for each row
  execute function public.protect_documents_integrity();

alter table public.documents enable row level security;

drop policy if exists "documents_select_authorized" on public.documents;
create policy "documents_select_authorized"
  on public.documents
  for select
  to authenticated
  using (
    public.is_active_admin()
    or (
      status in ('active', 'archived')
      and public.can_manage_folder(folder_id)
    )
    or (
      status = 'active'
      and public.can_view_folder(folder_id)
      and exists (
        select 1
        from public.folders f
        where f.id = folder_id
          and f.is_archived = false
      )
    )
  );

drop policy if exists "documents_insert_authorized" on public.documents;
create policy "documents_insert_authorized"
  on public.documents
  for insert
  to authenticated
  with check (
    public.is_active_admin()
    or (
      uploaded_by = auth.uid()
      and status = 'active'
      and public.can_upload_folder(folder_id)
      and exists (
        select 1
        from public.folders f
        where f.id = folder_id
          and f.is_archived = false
      )
    )
  );

drop policy if exists "documents_update_authorized" on public.documents;
create policy "documents_update_authorized"
  on public.documents
  for update
  to authenticated
  using (
    public.is_active_admin()
    or (
      status in ('active', 'archived')
      and public.can_manage_folder(folder_id)
    )
  )
  with check (
    public.is_active_admin()
    or (
      status in ('active', 'archived')
      and public.can_manage_folder(folder_id)
      and exists (
        select 1
        from public.folders f
        where f.id = folder_id
          and f.is_archived = false
      )
    )
  );

drop policy if exists "documents_delete_authorized" on public.documents;
create policy "documents_delete_authorized"
  on public.documents
  for delete
  to authenticated
  using (
    public.is_active_admin()
    or (
      status in ('active', 'archived')
      and public.can_manage_folder(folder_id)
    )
  );

grant select, insert, update, delete
  on table public.documents
  to authenticated, service_role;

revoke all privileges
  on table public.documents
  from anon;

-- Audit Log bersifat append-only
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_name text,
  actor_role public.app_role,
  action text not null check (char_length(btrim(action)) >= 2),
  entity_type text not null check (char_length(btrim(entity_type)) >= 2),
  entity_id text,
  folder_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_at_idx
  on public.audit_logs (created_at desc);

create index if not exists audit_logs_actor_id_idx
  on public.audit_logs (actor_id, created_at desc);

create index if not exists audit_logs_action_idx
  on public.audit_logs (action, created_at desc);

create index if not exists audit_logs_folder_id_idx
  on public.audit_logs (folder_id, created_at desc);

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Audit log bersifat append-only dan tidak dapat diubah atau dihapus.';
end;
$$;

drop trigger if exists prevent_audit_log_update_delete on public.audit_logs;
create trigger prevent_audit_log_update_delete
  before update or delete on public.audit_logs
  for each row
  execute function public.prevent_audit_log_mutation();

alter table public.audit_logs enable row level security;

drop policy if exists "audit_logs_select_authorized" on public.audit_logs;
create policy "audit_logs_select_authorized"
  on public.audit_logs
  for select
  to authenticated
  using (
    public.is_active_admin()
    or (
      public.current_user_role() in ('kepala_sekolah', 'staff_tu')
      and folder_id is not null
      and public.can_view_folder(folder_id)
    )
  );

-- Seluruh penulisan audit log dilakukan oleh backend (service_role)
-- dan tidak dapat diubah/dihapus oleh client
revoke all privileges
  on table public.audit_logs
  from public, anon, authenticated;

grant select
  on table public.audit_logs
  to authenticated;

grant select, insert
  on table public.audit_logs
  to service_role;
