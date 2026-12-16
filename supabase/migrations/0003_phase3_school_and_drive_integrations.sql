-- Fase 3: Pengaturan Sekolah & Integrasi Google Drive (server-side only untuk token)
-- Dapat dijalankan melalui Supabase Dashboard SQL Editor (New Query) atau Supabase CLI.

create table if not exists public.school_settings (
  id uuid primary key default gen_random_uuid(),
  singleton_key text not null unique default 'default' check (singleton_key = 'default'),
  school_name text not null default 'Sekolah Nusantara' check (char_length(btrim(school_name)) >= 2),
  school_address text not null default '',
  school_phone text,
  school_logo_drive_file_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_school_settings_updated_at on public.school_settings;
create trigger set_school_settings_updated_at
  before update on public.school_settings
  for each row
  execute function public.handle_updated_at();

alter table public.school_settings enable row level security;

drop policy if exists "school_settings_select_active" on public.school_settings;
create policy "school_settings_select_active"
  on public.school_settings
  for select
  to authenticated
  using (public.is_active_user());

drop policy if exists "school_settings_insert_admin" on public.school_settings;
create policy "school_settings_insert_admin"
  on public.school_settings
  for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "school_settings_update_admin" on public.school_settings;
create policy "school_settings_update_admin"
  on public.school_settings
  for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "school_settings_delete_admin" on public.school_settings;
create policy "school_settings_delete_admin"
  on public.school_settings
  for delete
  to authenticated
  using (public.is_active_admin());

grant select, insert, update, delete
  on table public.school_settings
  to authenticated, service_role;

revoke all privileges
  on table public.school_settings
  from anon;

insert into public.school_settings (singleton_key, school_name, school_address)
values ('default', 'Sekolah Nusantara', 'Alamat sekolah belum diatur')
on conflict (singleton_key) do nothing;

-- Tabel integrasi Google Drive: TIDAK BOLEH diakses langsung oleh client/authenticated/anon.
-- Hanya service_role di server yang boleh membaca dan menulis token terenkripsi.
create table if not exists public.drive_integrations (
  id uuid primary key default gen_random_uuid(),
  provider text not null unique default 'google_drive' check (provider = 'google_drive'),
  connected_email text,
  root_folder_id text,
  status text not null default 'disconnected' check (
    status in ('disconnected', 'connected', 'needs_reconnect', 'error')
  ),
  encrypted_refresh_token text,
  token_iv text,
  token_auth_tag text,
  last_error text,
  connected_by uuid references public.profiles (id) on delete set null,
  connected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_drive_integrations_updated_at on public.drive_integrations;
create trigger set_drive_integrations_updated_at
  before update on public.drive_integrations
  for each row
  execute function public.handle_updated_at();

alter table public.drive_integrations enable row level security;

-- Tolak seluruh akses client/authenticated/anon secara eksplisit
revoke all privileges
  on table public.drive_integrations
  from public, anon, authenticated;

grant all privileges
  on table public.drive_integrations
  to service_role;
