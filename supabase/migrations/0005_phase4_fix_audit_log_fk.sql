-- Perbaikan Fase 4: Hapus foreign key ON DELETE SET NULL pada audit_logs
-- Alasan: audit_logs memiliki trigger append-only (prevent_audit_log_update_delete)
-- yang memblokir UPDATE. Adanya ON DELETE SET NULL menyebabkan penghapusan folder
-- atau pengguna yang pernah tercatat di audit_logs gagal karena PostgreSQL mencoba
-- meng-update kolom folder_id / actor_id menjadi NULL.
-- Dengan menghapus FK ini, snapshot actor_id & folder_id tetap utuh (immutable)
-- dan penghapusan folder kosong berjalan normal.

alter table public.audit_logs
  drop constraint if exists audit_logs_folder_id_fkey;

alter table public.audit_logs
  drop constraint if exists audit_logs_actor_id_fkey;
