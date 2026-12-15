-- Fase 1: Enum role, tabel profiles, helper fungsi, trigger proteksi, dan RLS
-- Dapat dijalankan melalui Supabase CLI (`supabase db push`) atau Supabase SQL Editor.

do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'app_role' and n.nspname = 'public'
  ) then
    create type public.app_role as enum (
      'admin',
      'guru',
      'staff_tu',
      'kepala_sekolah'
    );
  end if;
end
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) >= 2),
  email text not null unique,
  role public.app_role not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_is_active_idx on public.profiles (is_active);
create unique index if not exists profiles_email_lower_uidx on public.profiles (lower(email));

-- Trigger untuk memperbarui updated_at secara otomatis
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.handle_updated_at();

-- Helper SECURITY DEFINER untuk menghindari rekursi RLS pada tabel profiles
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active = true
  );
$$;

create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.is_active = true
  );
$$;

create or replace function public.current_user_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active = true
  limit 1;
$$;

revoke all on function public.is_active_user() from public;
grant execute on function public.is_active_user() to authenticated;

revoke all on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to authenticated;

revoke all on function public.current_user_role() from public;
grant execute on function public.current_user_role() to authenticated;

-- Trigger proteksi agar user biasa tidak dapat mengubah role, is_active, atau email sendiri
create or replace function public.protect_profiles_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  other_active_admin_exists boolean;
begin
  -- Izinkan operasi langsung dari service_role atau SQL admin (tanpa auth.uid())
  if auth.role() = 'service_role' or auth.uid() is null then
    return new;
  end if;

  if (
    new.role is distinct from old.role
    or new.is_active is distinct from old.is_active
    or new.email is distinct from old.email
  ) then
    if not public.is_active_admin() then
      raise exception 'Forbidden: hanya Admin aktif yang dapat mengubah role, status aktif, atau email.';
    end if;
  end if;

  -- Cegah Admin menonaktifkan atau menurunkan role satu-satunya Admin aktif
  if old.id = auth.uid() and old.role = 'admin' and old.is_active = true then
    if new.role <> 'admin' or new.is_active = false then
      select exists (
        select 1
        from public.profiles p
        where p.id <> old.id
          and p.role = 'admin'
          and p.is_active = true
      ) into other_active_admin_exists;

      if not other_active_admin_exists then
        raise exception 'Tidak dapat menonaktifkan atau menurunkan role satu-satunya Admin aktif.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profiles_sensitive_columns on public.profiles;
create trigger protect_profiles_sensitive_columns
  before update on public.profiles
  for each row
  execute function public.protect_profiles_sensitive_columns();

-- Aktifkan Row Level Security
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id and is_active = true);

drop policy if exists "profiles_select_admin" on public.profiles;
create policy "profiles_select_admin"
  on public.profiles
  for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id and is_active = true)
  with check (auth.uid() = id and is_active = true);

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin"
  on public.profiles
  for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- Hak akses eksplisit tabel & tipe agar kompatibel dengan project Supabase baru
grant usage on schema public to authenticated, service_role;
grant usage on type public.app_role to authenticated, service_role;
grant all privileges on table public.profiles to service_role;
grant select, update on table public.profiles to authenticated;
revoke all privileges on table public.profiles from anon;
