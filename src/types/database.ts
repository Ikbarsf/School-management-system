export const APP_ROLES = [
  "admin",
  "guru",
  "staff_tu",
  "kepala_sekolah",
] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  guru: "Guru",
  staff_tu: "Staff TU",
  kepala_sekolah: "Kepala Sekolah",
};

export type PrincipalType = "role" | "user";

export type DriveIntegrationStatus =
  "disconnected" | "connected" | "needs_reconnect" | "error";

export type DocumentStatus = "active" | "archived" | "upload_failed";

export type LetterStatus = "draft" | "final";

export type LetterFieldType = "text" | "textarea" | "date";

export type LetterFieldSource = "input" | "system";

export type LetterPlaceholderField = {
  key: string;
  label: string;
  type: LetterFieldType;
  required: boolean;
  source: LetterFieldSource;
  placeholder?: string;
};

export type LetterTemplateRecord = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  drive_file_id: string;
  original_filename: string;
  file_size_bytes: number;
  placeholders: LetterPlaceholderField[];
  number_pattern: string;
  is_active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type LetterNumberSequenceRecord = {
  id: string;
  scope_key: string;
  period_year: number;
  last_seq: number;
  updated_at: string;
};

export type LetterRecord = {
  id: string;
  template_id: string;
  template_name_snapshot: string;
  template_code_snapshot: string;
  letter_number: string | null;
  sequence_number: number | null;
  sequence_year: number | null;
  letter_date: string;
  recipient_name: string;
  subject: string;
  form_data: Record<string, string>;
  generated_drive_file_id: string | null;
  generated_filename: string | null;
  generated_file_size_bytes: number | null;
  archive_folder_id: string | null;
  status: LetterStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
  finalized_by: string | null;
  finalized_at: string | null;
};

export type DocumentRecord = {
  id: string;
  folder_id: string;
  name: string;
  original_filename: string;
  description: string | null;
  drive_file_id: string | null;
  mime_type: string;
  file_extension: string;
  file_size_bytes: number;
  uploaded_by: string;
  status: DocumentStatus;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
};

export type AuditLogRecord = {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: AppRole | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  folder_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type SchoolSettingsRecord = {
  id: string;
  singleton_key: string;
  school_name: string;
  school_address: string;
  school_phone: string | null;
  school_logo_drive_file_id: string | null;
  created_at: string;
  updated_at: string;
};

export type DriveIntegrationRecord = {
  id: string;
  provider: string;
  connected_email: string | null;
  root_folder_id: string | null;
  status: DriveIntegrationStatus;
  encrypted_refresh_token: string | null;
  token_iv: string | null;
  token_auth_tag: string | null;
  last_error: string | null;
  connected_by: string | null;
  connected_at: string | null;
  created_at: string;
  updated_at: string;
};

export type EffectiveFolderPermissions = {
  can_view: boolean;
  can_download: boolean;
  can_upload: boolean;
  can_manage: boolean;
};

export type ProfileRecord = {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type DocumentCategoryRecord = {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type FolderRecord = {
  id: string;
  parent_id: string | null;
  category_id: string | null;
  name: string;
  description: string | null;
  drive_folder_id: string | null;
  created_by: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
};

export type FolderPermissionRecord = {
  id: string;
  folder_id: string;
  principal_type: PrincipalType;
  principal_role: AppRole | null;
  principal_user_id: string | null;
  can_view: boolean;
  can_download: boolean;
  can_upload: boolean;
  can_manage: boolean;
  granted_by: string;
  created_at: string;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRecord;
        Insert: {
          id: string;
          full_name: string;
          email: string;
          role: AppRole;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          role?: AppRole;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      document_categories: {
        Row: DocumentCategoryRecord;
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          description?: string | null;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      folders: {
        Row: FolderRecord;
        Insert: {
          id?: string;
          parent_id?: string | null;
          category_id?: string | null;
          name: string;
          description?: string | null;
          drive_folder_id?: string | null;
          created_by: string;
          is_archived?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          parent_id?: string | null;
          category_id?: string | null;
          name?: string;
          description?: string | null;
          drive_folder_id?: string | null;
          is_archived?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      folder_permissions: {
        Row: FolderPermissionRecord;
        Insert: {
          id?: string;
          folder_id: string;
          principal_type: PrincipalType;
          principal_role?: AppRole | null;
          principal_user_id?: string | null;
          can_view?: boolean;
          can_download?: boolean;
          can_upload?: boolean;
          can_manage?: boolean;
          granted_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          can_view?: boolean;
          can_download?: boolean;
          can_upload?: boolean;
          can_manage?: boolean;
          granted_by?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      school_settings: {
        Row: SchoolSettingsRecord;
        Insert: {
          id?: string;
          singleton_key?: string;
          school_name: string;
          school_address?: string;
          school_phone?: string | null;
          school_logo_drive_file_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          school_name?: string;
          school_address?: string;
          school_phone?: string | null;
          school_logo_drive_file_id?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      drive_integrations: {
        Row: DriveIntegrationRecord;
        Insert: {
          id?: string;
          provider?: string;
          connected_email?: string | null;
          root_folder_id?: string | null;
          status?: DriveIntegrationStatus;
          encrypted_refresh_token?: string | null;
          token_iv?: string | null;
          token_auth_tag?: string | null;
          last_error?: string | null;
          connected_by?: string | null;
          connected_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          connected_email?: string | null;
          root_folder_id?: string | null;
          status?: DriveIntegrationStatus;
          encrypted_refresh_token?: string | null;
          token_iv?: string | null;
          token_auth_tag?: string | null;
          last_error?: string | null;
          connected_by?: string | null;
          connected_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      documents: {
        Row: DocumentRecord;
        Insert: {
          id?: string;
          folder_id: string;
          name: string;
          original_filename: string;
          description?: string | null;
          drive_file_id?: string | null;
          mime_type: string;
          file_extension: string;
          file_size_bytes: number;
          uploaded_by: string;
          status?: DocumentStatus;
          failure_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          folder_id?: string;
          name?: string;
          description?: string | null;
          status?: DocumentStatus;
          failure_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: AuditLogRecord;
        Insert: {
          id?: string;
          actor_id?: string | null;
          actor_name?: string | null;
          actor_role?: AppRole | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          folder_id?: string | null;
          metadata?: Record<string, unknown>;
          created_at?: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      letter_templates: {
        Row: LetterTemplateRecord;
        Insert: {
          id?: string;
          code: string;
          name: string;
          description?: string | null;
          drive_file_id: string;
          original_filename: string;
          file_size_bytes?: number;
          placeholders?: LetterPlaceholderField[];
          number_pattern?: string;
          is_active?: boolean;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          name?: string;
          description?: string | null;
          drive_file_id?: string;
          original_filename?: string;
          file_size_bytes?: number;
          placeholders?: LetterPlaceholderField[];
          number_pattern?: string;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      letter_number_sequences: {
        Row: LetterNumberSequenceRecord;
        Insert: {
          id?: string;
          scope_key: string;
          period_year: number;
          last_seq?: number;
          updated_at?: string;
        };
        Update: {
          last_seq?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      letters: {
        Row: LetterRecord;
        Insert: {
          id?: string;
          template_id: string;
          template_name_snapshot: string;
          template_code_snapshot: string;
          letter_number?: string | null;
          sequence_number?: number | null;
          sequence_year?: number | null;
          letter_date?: string;
          recipient_name?: string;
          subject?: string;
          form_data?: Record<string, string>;
          generated_drive_file_id?: string | null;
          generated_filename?: string | null;
          generated_file_size_bytes?: number | null;
          archive_folder_id?: string | null;
          status?: LetterStatus;
          created_by: string;
          created_at?: string;
          updated_at?: string;
          finalized_by?: string | null;
          finalized_at?: string | null;
        };
        Update: {
          template_id?: string;
          template_name_snapshot?: string;
          template_code_snapshot?: string;
          letter_number?: string | null;
          sequence_number?: number | null;
          sequence_year?: number | null;
          letter_date?: string;
          recipient_name?: string;
          subject?: string;
          form_data?: Record<string, string>;
          generated_drive_file_id?: string | null;
          generated_filename?: string | null;
          generated_file_size_bytes?: number | null;
          archive_folder_id?: string | null;
          status?: LetterStatus;
          finalized_by?: string | null;
          finalized_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      allocate_next_letter_number: {
        Args: {
          p_scope_key?: string;
          p_year?: number;
        };
        Returns: number;
      };
      is_active_user: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_active_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      current_user_role: {
        Args: Record<PropertyKey, never>;
        Returns: AppRole | null;
      };
      effective_folder_permissions: {
        Args: {
          p_folder_id: string;
          p_user_id?: string;
        };
        Returns: EffectiveFolderPermissions[];
      };
      can_view_folder: {
        Args: {
          p_folder_id: string;
        };
        Returns: boolean;
      };
      can_download_folder: {
        Args: {
          p_folder_id: string;
        };
        Returns: boolean;
      };
      can_upload_folder: {
        Args: {
          p_folder_id: string;
        };
        Returns: boolean;
      };
      can_manage_folder: {
        Args: {
          p_folder_id: string;
        };
        Returns: boolean;
      };
    };
    Enums: {
      app_role: AppRole;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
