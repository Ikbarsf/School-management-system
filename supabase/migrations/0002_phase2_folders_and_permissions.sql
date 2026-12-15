-- Fase 2: Kategori dokumen, Folder Sekolah, Permission Folder + Inheritance, dan RLS
-- Dapat dijalankan melalui Supabase CLI (`supabase db push`) atau Supabase SQL Editor.

create table if not exists public.document_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) >= 2),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists document_categories_name_lower_uidx
  on public.document_categories (lower(btrim(name)));

drop trigger if exists set_document_categories_updated_at on public.document_categories;
create trigger set_document_categories_updated_at
  before update on public.document_categories
  for each row
  execute function public.handle_updated_at();

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.folders (id) on delete restrict,
  category_id uuid references public.document_categories (id) on delete set null,
  name text not null check (char_length(btrim(name)) >= 1),
  description text,
  drive_folder_id text unique,
  created_by uuid not null references public.profiles (id) on delete restrict,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists folders_parent_id_idx on public.folders (parent_id);
create index if not exists folders_category_id_idx on public.folders (category_id);
create index if not exists folders_is_archived_idx on public.folders (is_archived);
create unique index if not exists folders_parent_name_uidx
  on public.folders (
    coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(btrim(name))
  );

drop trigger if exists set_folders_updated_at on public.folders;
create trigger set_folders_updated_at
  before update on public.folders
  for each row
  execute function public.handle_updated_at();

-- Cegah siklus parent_id (folder tidak boleh menjadi induk dari dirinya sendiri atau turunannya)
create or replace function public.validate_folder_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  has_cycle boolean;
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
  end if;

  if new.parent_id is null then
    if tg_op = 'UPDATE' and old.parent_id is not null then
      if auth.role() <> 'service_role' and auth.uid() is not null and not public.is_active_admin() then
        raise exception 'Forbidden: hanya Admin yang dapat memindahkan folder ke tingkat utama.';
      end if;
    end if;
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Folder tidak dapat menjadi induk dari dirinya sendiri.';
  end if;

  if tg_op = 'UPDATE' and new.parent_id is distinct from old.parent_id then
    if auth.role() <> 'service_role' and auth.uid() is not null and not public.is_active_admin() then
      if not public.can_manage_folder(new.parent_id) then
        raise exception 'Forbidden: Anda tidak memiliki izin mengelola folder tujuan.';
      end if;
    end if;

    with recursive ancestors as (
      select f.id, f.parent_id, 0 as depth
      from public.folders f
      where f.id = new.parent_id
      union all
      select p.id, p.parent_id, a.depth + 1
      from public.folders p
      join ancestors a on p.id = a.parent_id
      where a.depth < 32
    )
    select exists (
      select 1 from ancestors where id = new.id
    ) into has_cycle;

    if has_cycle then
      raise exception 'Hierarki folder tidak valid: terdeteksi siklus induk-anak.';
    end if;
  end if;

  return new;
end;
$$;

create table if not exists public.folder_permissions (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.folders (id) on delete cascade,
  principal_type text not null check (principal_type in ('role', 'user')),
  principal_role public.app_role,
  principal_user_id uuid references public.profiles (id) on delete cascade,
  can_view boolean not null default false,
  can_download boolean not null default false,
  can_upload boolean not null default false,
  can_manage boolean not null default false,
  granted_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint folder_permissions_principal_chk check (
    (principal_type = 'role' and principal_role is not null and principal_user_id is null)
    or
    (principal_type = 'user' and principal_user_id is not null and principal_role is null)
  )
);

create index if not exists folder_permissions_folder_id_idx
  on public.folder_permissions (folder_id);
create index if not exists folder_permissions_principal_user_idx
  on public.folder_permissions (principal_user_id)
  where principal_type = 'user';
create unique index if not exists folder_permissions_role_uidx
  on public.folder_permissions (folder_id, principal_role)
  where principal_type = 'role';
create unique index if not exists folder_permissions_user_uidx
  on public.folder_permissions (folder_id, principal_user_id)
  where principal_type = 'user';

drop trigger if exists set_folder_permissions_updated_at on public.folder_permissions;
create trigger set_folder_permissions_updated_at
  before update on public.folder_permissions
  for each row
  execute function public.handle_updated_at();

-- Normalisasi: can_manage selalu mencakup view, download, dan upload
create or replace function public.normalize_folder_permission_flags()
returns trigger
language plpgsql
as $$
begin
  if new.can_manage = true then
    new.can_view := true;
    new.can_download := true;
    new.can_upload := true;
  end if;
  return new;
end;
$$;

drop trigger if exists normalize_folder_permission_flags on public.folder_permissions;
create trigger normalize_folder_permission_flags
  before insert or update on public.folder_permissions
  for each row
  execute function public.normalize_folder_permission_flags();

-- Evaluasi effective permission dengan inheritance dari parent dan override eksplisit terdekat per principal.
-- p_fallback_parent_id digunakan saat baris baru belum terlihat di snapshot selama INSERT ... RETURNING.
create or replace function public.effective_folder_permissions_for_row(
  p_folder_id uuid,
  p_fallback_parent_id uuid,
  p_user_id uuid default auth.uid()
)
returns table (
  can_view boolean,
  can_download boolean,
  can_upload boolean,
  can_manage boolean
)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_role public.app_role;
  v_is_active boolean;
  v_actual_parent_id uuid;
  v_start_parent_id uuid;
  u_view boolean := false;
  u_download boolean := false;
  u_upload boolean := false;
  u_manage boolean := false;
  r_view boolean := false;
  r_download boolean := false;
  r_upload boolean := false;
  r_manage boolean := false;
begin
  if p_folder_id is null or p_user_id is null then
    return query select false, false, false, false;
    return;
  end if;

  select p.role, p.is_active
    into v_role, v_is_active
  from public.profiles p
  where p.id = p_user_id;

  if not found or v_is_active is not true then
    return query select false, false, false, false;
    return;
  end if;

  -- Admin aktif selalu memiliki akses penuh ke seluruh Folder Sekolah
  if v_role = 'admin' then
    return query select true, true, true, true;
    return;
  end if;

  select f.parent_id
    into v_actual_parent_id
  from public.folders f
  where f.id = p_folder_id;

  if found then
    v_start_parent_id := v_actual_parent_id;
  else
    v_start_parent_id := p_fallback_parent_id;
  end if;

  -- Ambil grant user eksplisit terdekat sepanjang rantai folder -> parent -> root
  with recursive chain as (
    select p_folder_id as id, v_start_parent_id as parent_id, 0 as depth
    union all
    select p.id, p.parent_id, c.depth + 1
    from public.folders p
    join chain c on p.id = c.parent_id
    where c.depth < 32
  )
  select
    fp.can_view,
    fp.can_download,
    fp.can_upload,
    fp.can_manage
  into u_view, u_download, u_upload, u_manage
  from chain c
  join public.folder_permissions fp on fp.folder_id = c.id
  where fp.principal_type = 'user'
    and fp.principal_user_id = p_user_id
  order by c.depth asc
  limit 1;

  -- Ambil grant role eksplisit terdekat sepanjang rantai folder -> parent -> root
  with recursive chain as (
    select p_folder_id as id, v_start_parent_id as parent_id, 0 as depth
    union all
    select p.id, p.parent_id, c.depth + 1
    from public.folders p
    join chain c on p.id = c.parent_id
    where c.depth < 32
  )
  select
    fp.can_view,
    fp.can_download,
    fp.can_upload,
    fp.can_manage
  into r_view, r_download, r_upload, r_manage
  from chain c
  join public.folder_permissions fp on fp.folder_id = c.id
  where fp.principal_type = 'role'
    and fp.principal_role = v_role
  order by c.depth asc
  limit 1;

  u_manage := coalesce(u_manage, false) or coalesce(r_manage, false);
  u_view := u_manage or coalesce(u_view, false) or coalesce(r_view, false);
  u_download := u_manage or coalesce(u_download, false) or coalesce(r_download, false);
  u_upload := u_manage or coalesce(u_upload, false) or coalesce(r_upload, false);

  return query select u_view, u_download, u_upload, u_manage;
end;
$$;

create or replace function public.effective_folder_permissions(
  p_folder_id uuid,
  p_user_id uuid default auth.uid()
)
returns table (
  can_view boolean,
  can_download boolean,
  can_upload boolean,
  can_manage boolean
)
language sql
volatile
security definer
set search_path = public
as $$
  select ep.can_view, ep.can_download, ep.can_upload, ep.can_manage
  from public.effective_folder_permissions_for_row(p_folder_id, null, p_user_id) ep;
$$;

create or replace function public.can_view_folder_row(
  p_folder_id uuid,
  p_parent_id uuid
)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce(
    (
      select ep.can_view
      from public.effective_folder_permissions_for_row(p_folder_id, p_parent_id, auth.uid()) ep
    ),
    false
  );
$$;

create or replace function public.can_manage_folder_row(
  p_folder_id uuid,
  p_parent_id uuid
)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce(
    (
      select ep.can_manage
      from public.effective_folder_permissions_for_row(p_folder_id, p_parent_id, auth.uid()) ep
    ),
    false
  );
$$;

create or replace function public.can_view_folder(p_folder_id uuid)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce(
    (select ep.can_view from public.effective_folder_permissions(p_folder_id, auth.uid()) ep),
    false
  );
$$;

create or replace function public.can_download_folder(p_folder_id uuid)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce(
    (select ep.can_download from public.effective_folder_permissions(p_folder_id, auth.uid()) ep),
    false
  );
$$;

create or replace function public.can_upload_folder(p_folder_id uuid)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce(
    (select ep.can_upload from public.effective_folder_permissions(p_folder_id, auth.uid()) ep),
    false
  );
$$;

create or replace function public.can_manage_folder(p_folder_id uuid)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce(
    (select ep.can_manage from public.effective_folder_permissions(p_folder_id, auth.uid()) ep),
    false
  );
$$;

drop trigger if exists validate_folder_hierarchy_trigger on public.folders;
create trigger validate_folder_hierarchy_trigger
  before insert or update on public.folders
  for each row
  execute function public.validate_folder_hierarchy();

revoke all on function public.effective_folder_permissions_for_row(uuid, uuid, uuid) from public;
grant execute on function public.effective_folder_permissions_for_row(uuid, uuid, uuid) to authenticated, service_role;

revoke all on function public.effective_folder_permissions(uuid, uuid) from public;
grant execute on function public.effective_folder_permissions(uuid, uuid) to authenticated, service_role;

revoke all on function public.can_view_folder_row(uuid, uuid) from public;
grant execute on function public.can_view_folder_row(uuid, uuid) to authenticated, service_role;

revoke all on function public.can_manage_folder_row(uuid, uuid) from public;
grant execute on function public.can_manage_folder_row(uuid, uuid) to authenticated, service_role;

revoke all on function public.can_view_folder(uuid) from public;
grant execute on function public.can_view_folder(uuid) to authenticated, service_role;

revoke all on function public.can_download_folder(uuid) from public;
grant execute on function public.can_download_folder(uuid) to authenticated, service_role;

revoke all on function public.can_upload_folder(uuid) from public;
grant execute on function public.can_upload_folder(uuid) to authenticated, service_role;

revoke all on function public.can_manage_folder(uuid) from public;
grant execute on function public.can_manage_folder(uuid) to authenticated, service_role;

-- RLS: document_categories
alter table public.document_categories enable row level security;

drop policy if exists "document_categories_select_active" on public.document_categories;
create policy "document_categories_select_active"
  on public.document_categories
  for select
  to authenticated
  using (
    public.is_active_admin()
    or (public.is_active_user() and is_active = true)
  );

drop policy if exists "document_categories_insert_admin" on public.document_categories;
create policy "document_categories_insert_admin"
  on public.document_categories
  for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "document_categories_update_admin" on public.document_categories;
create policy "document_categories_update_admin"
  on public.document_categories
  for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "document_categories_delete_admin" on public.document_categories;
create policy "document_categories_delete_admin"
  on public.document_categories
  for delete
  to authenticated
  using (public.is_active_admin());

-- RLS: folders
alter table public.folders enable row level security;

drop policy if exists "folders_select_visible" on public.folders;
create policy "folders_select_visible"
  on public.folders
  for select
  to authenticated
  using (
    public.is_active_admin()
    or public.can_manage_folder_row(id, parent_id)
    or (is_archived = false and public.can_view_folder_row(id, parent_id))
  );

drop policy if exists "folders_insert_authorized" on public.folders;
create policy "folders_insert_authorized"
  on public.folders
  for insert
  to authenticated
  with check (
    public.is_active_admin()
    or (
      created_by = auth.uid()
      and parent_id is not null
      and public.can_manage_folder(parent_id)
    )
  );

drop policy if exists "folders_update_authorized" on public.folders;
create policy "folders_update_authorized"
  on public.folders
  for update
  to authenticated
  using (
    public.is_active_admin()
    or public.can_manage_folder(id)
  )
  with check (
    public.is_active_admin()
    or public.can_manage_folder(id)
  );

drop policy if exists "folders_delete_authorized" on public.folders;
create policy "folders_delete_authorized"
  on public.folders
  for delete
  to authenticated
  using (
    public.is_active_admin()
    or (parent_id is not null and public.can_manage_folder(id))
  );

-- RLS: folder_permissions
alter table public.folder_permissions enable row level security;

drop policy if exists "folder_permissions_select_authorized" on public.folder_permissions;
create policy "folder_permissions_select_authorized"
  on public.folder_permissions
  for select
  to authenticated
  using (
    public.is_active_admin()
    or public.can_manage_folder(folder_id)
  );

drop policy if exists "folder_permissions_insert_authorized" on public.folder_permissions;
create policy "folder_permissions_insert_authorized"
  on public.folder_permissions
  for insert
  to authenticated
  with check (
    public.is_active_admin()
    or public.can_manage_folder(folder_id)
  );

drop policy if exists "folder_permissions_update_authorized" on public.folder_permissions;
create policy "folder_permissions_update_authorized"
  on public.folder_permissions
  for update
  to authenticated
  using (
    public.is_active_admin()
    or public.can_manage_folder(folder_id)
  )
  with check (
    public.is_active_admin()
    or public.can_manage_folder(folder_id)
  );

drop policy if exists "folder_permissions_delete_authorized" on public.folder_permissions;
create policy "folder_permissions_delete_authorized"
  on public.folder_permissions
  for delete
  to authenticated
  using (
    public.is_active_admin()
    or public.can_manage_folder(folder_id)
  );

-- Hak akses eksplisit tabel Fase 2
grant select, insert, update, delete
  on table public.document_categories, public.folders, public.folder_permissions
  to authenticated, service_role;

revoke all privileges
  on table public.document_categories, public.folders, public.folder_permissions
  from anon;

-- Seed awal kategori dokumen (dapat diubah atau dinonaktifkan oleh Admin)
insert into public.document_categories (name, description, is_active)
values
  ('Pembelajaran', 'Modul ajar, perangkat pembelajaran, dan evaluasi.', true),
  ('Kesiswaan', 'Administrasi dan kegiatan peserta didik.', true),
  ('Kurikulum', 'Dokumen kurikulum, silabus, dan kalender akademik.', true),
  ('Tata Usaha', 'Surat masuk, surat keluar, dan administrasi umum.', true),
  ('Dokumen Umum', 'Dokumen sekolah yang bersifat umum.', true)
on conflict do nothing;
