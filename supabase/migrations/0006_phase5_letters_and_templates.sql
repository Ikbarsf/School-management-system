-- Fase 5: Surat-menyurat TU (`letter_templates`, `letter_number_sequences`, `letters`)
-- Dapat dijalankan melalui Supabase Dashboard SQL Editor (New Query) atau Supabase CLI.

create table if not exists public.letter_templates (
  id uuid primary key default gen_random_uuid(),
  code text not null check (
    char_length(btrim(code)) between 2 and 20
    and code ~ '^[A-Z0-9][A-Z0-9-]*$'
  ),
  name text not null check (char_length(btrim(name)) >= 2),
  description text,
  drive_file_id text not null unique,
  original_filename text not null check (char_length(btrim(original_filename)) >= 1),
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  placeholders jsonb not null default '[]'::jsonb,
  number_pattern text not null default '{seq}/{code}/{roman_month}/{year}' check (
    char_length(btrim(number_pattern)) >= 5
    and number_pattern like '%{seq}%'
  ),
  is_active boolean not null default true,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists letter_templates_code_uidx
  on public.letter_templates (upper(code));

create index if not exists letter_templates_active_name_idx
  on public.letter_templates (is_active, name);

drop trigger if exists set_letter_templates_updated_at on public.letter_templates;
create trigger set_letter_templates_updated_at
  before update on public.letter_templates
  for each row
  execute function public.handle_updated_at();

alter table public.letter_templates enable row level security;

drop policy if exists "letter_templates_select_authorized" on public.letter_templates;
create policy "letter_templates_select_authorized"
  on public.letter_templates
  for select
  to authenticated
  using (
    public.is_active_admin()
    or (
      public.is_active_user()
      and public.current_user_role() = 'staff_tu'
      and is_active = true
    )
  );

drop policy if exists "letter_templates_insert_admin" on public.letter_templates;
create policy "letter_templates_insert_admin"
  on public.letter_templates
  for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "letter_templates_update_admin" on public.letter_templates;
create policy "letter_templates_update_admin"
  on public.letter_templates
  for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "letter_templates_delete_admin" on public.letter_templates;
create policy "letter_templates_delete_admin"
  on public.letter_templates
  for delete
  to authenticated
  using (public.is_active_admin());

grant select, insert, update, delete
  on table public.letter_templates
  to authenticated, service_role;

revoke all privileges
  on table public.letter_templates
  from anon;

-- Counter sequence nomor surat per scope & tahun agar aman dari race condition/duplikasi
create table if not exists public.letter_number_sequences (
  id uuid primary key default gen_random_uuid(),
  scope_key text not null check (char_length(btrim(scope_key)) >= 1),
  period_year integer not null check (period_year between 2000 and 2100),
  last_seq integer not null default 0 check (last_seq >= 0),
  updated_at timestamptz not null default now(),
  constraint letter_number_sequences_scope_year_uidx unique (scope_key, period_year)
);

drop trigger if exists set_letter_number_sequences_updated_at on public.letter_number_sequences;
create trigger set_letter_number_sequences_updated_at
  before update on public.letter_number_sequences
  for each row
  execute function public.handle_updated_at();

alter table public.letter_number_sequences enable row level security;

-- Tolak akses langsung client ke tabel sequence; gunakan RPC allocate_next_letter_number
revoke all privileges
  on table public.letter_number_sequences
  from anon, authenticated;

grant select, insert, update, delete
  on table public.letter_number_sequences
  to service_role;

create or replace function public.allocate_next_letter_number(
  p_scope_key text default 'GLOBAL',
  p_year integer default extract(year from current_date)::integer
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_scope text := upper(btrim(coalesce(p_scope_key, 'GLOBAL')));
  v_seq integer;
begin
  if auth.role() <> 'service_role' and auth.uid() is not null then
    if not (
      public.is_active_admin()
      or (
        public.is_active_user()
        and public.current_user_role() = 'staff_tu'
      )
    ) then
      raise exception 'Forbidden: hanya Admin atau Staff TU aktif yang dapat mengalokasikan nomor surat.';
    end if;
  end if;

  if v_scope = '' then
    v_scope := 'GLOBAL';
  end if;

  if p_year is null or p_year < 2000 or p_year > 2100 then
    raise exception 'Tahun periode penomoran surat tidak valid.';
  end if;

  insert into public.letter_number_sequences (scope_key, period_year, last_seq)
  values (v_scope, p_year, 1)
  on conflict (scope_key, period_year)
  do update set
    last_seq = public.letter_number_sequences.last_seq + 1,
    updated_at = now()
  returning last_seq into v_seq;

  return v_seq;
end;
$$;

revoke all on function public.allocate_next_letter_number(text, integer) from public;
grant execute on function public.allocate_next_letter_number(text, integer)
  to authenticated, service_role;

-- Tabel arsip dan draft surat
create table if not exists public.letters (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.letter_templates (id) on delete restrict,
  template_name_snapshot text not null check (char_length(btrim(template_name_snapshot)) >= 1),
  template_code_snapshot text not null check (char_length(btrim(template_code_snapshot)) >= 1),
  letter_number text,
  sequence_number integer check (sequence_number is null or sequence_number >= 1),
  sequence_year integer check (sequence_year is null or sequence_year between 2000 and 2100),
  letter_date date not null default current_date,
  recipient_name text not null default '',
  subject text not null default '',
  form_data jsonb not null default '{}'::jsonb,
  generated_drive_file_id text unique,
  generated_filename text,
  generated_file_size_bytes bigint check (generated_file_size_bytes is null or generated_file_size_bytes >= 0),
  archive_folder_id uuid references public.folders (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'final')),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finalized_by uuid references public.profiles (id) on delete set null,
  finalized_at timestamptz,
  constraint letters_final_requires_number_and_file_chk check (
    status = 'draft'
    or (
      letter_number is not null
      and char_length(btrim(letter_number)) >= 3
      and sequence_number is not null
      and sequence_year is not null
      and generated_drive_file_id is not null
      and finalized_at is not null
    )
  )
);

create unique index if not exists letters_letter_number_unique_idx
  on public.letters (letter_number)
  where letter_number is not null;

create index if not exists letters_status_date_idx
  on public.letters (status, letter_date desc, created_at desc);

create index if not exists letters_template_id_idx
  on public.letters (template_id);

create index if not exists letters_created_by_idx
  on public.letters (created_by);

create index if not exists letters_archive_folder_idx
  on public.letters (archive_folder_id);

drop trigger if exists set_letters_updated_at on public.letters;
create trigger set_letters_updated_at
  before update on public.letters
  for each row
  execute function public.handle_updated_at();

-- Lindungi surat yang sudah final agar tidak dapat diubah/dihapus sembarangan
create or replace function public.protect_final_letters()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' or auth.uid() is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'final' then
      raise exception 'Forbidden: surat yang sudah difinalisasi tidak dapat dihapus.';
    end if;
    return old;
  end if;

  if old.status = 'final' then
    raise exception 'Forbidden: arsip surat yang sudah difinalisasi bersifat permanen dan tidak dapat diubah.';
  end if;

  if new.created_by is distinct from old.created_by then
    raise exception 'Forbidden: pembuat surat tidak dapat diubah.';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_final_letters_trigger on public.letters;
create trigger protect_final_letters_trigger
  before update or delete on public.letters
  for each row
  execute function public.protect_final_letters();

alter table public.letters enable row level security;

drop policy if exists "letters_select_authorized" on public.letters;
create policy "letters_select_authorized"
  on public.letters
  for select
  to authenticated
  using (
    public.is_active_admin()
    or (
      public.is_active_user()
      and public.current_user_role() = 'staff_tu'
    )
    or (
      public.is_active_user()
      and public.current_user_role() = 'kepala_sekolah'
      and status = 'final'
      and (
        archive_folder_id is null
        or public.can_view_folder(archive_folder_id)
      )
    )
  );

drop policy if exists "letters_insert_authorized" on public.letters;
create policy "letters_insert_authorized"
  on public.letters
  for insert
  to authenticated
  with check (
    public.is_active_admin()
    or (
      public.is_active_user()
      and public.current_user_role() = 'staff_tu'
      and created_by = auth.uid()
      and status = 'draft'
    )
  );

drop policy if exists "letters_update_authorized" on public.letters;
create policy "letters_update_authorized"
  on public.letters
  for update
  to authenticated
  using (
    (
      public.is_active_admin()
      and status = 'draft'
    )
    or (
      public.is_active_user()
      and public.current_user_role() = 'staff_tu'
      and status = 'draft'
    )
  )
  with check (
    public.is_active_admin()
    or (
      public.is_active_user()
      and public.current_user_role() = 'staff_tu'
    )
  );

drop policy if exists "letters_delete_authorized" on public.letters;
create policy "letters_delete_authorized"
  on public.letters
  for delete
  to authenticated
  using (
    (
      public.is_active_admin()
      and status = 'draft'
    )
    or (
      public.is_active_user()
      and public.current_user_role() = 'staff_tu'
      and status = 'draft'
      and created_by = auth.uid()
    )
  );

grant select, insert, update, delete
  on table public.letters
  to authenticated, service_role;

revoke all privileges
  on table public.letters
  from anon;
