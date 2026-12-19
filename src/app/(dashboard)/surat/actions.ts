"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAuditLog } from "@/lib/audit/service";
import { requireRole } from "@/lib/auth/session";
import { deleteDriveFile } from "@/lib/google-drive/drive-api";
import { getAuthorizedDriveContext } from "@/lib/google-drive/service";
import {
  letterFormInputSchema,
  updateLetterTemplateSchema,
} from "@/lib/letters/schemas";
import { deriveRecipientAndSubject } from "@/lib/letters/workflow";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface LetterActionState {
  status: "idle" | "success" | "error";
  message?: string;
  letterId?: string;
}

export async function updateLetterTemplateAction(
  input: z.infer<typeof updateLetterTemplateSchema>
): Promise<LetterActionState> {
  const profile = await requireRole(["admin"]);

  const parsed = updateLetterTemplateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ??
        "Data pembaruan template tidak valid.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("letter_templates")
    .update({
      name: parsed.data.name,
      code: parsed.data.code,
      description: parsed.data.description,
      number_pattern: parsed.data.numberPattern,
      is_active: parsed.data.isActive,
      placeholders: parsed.data.placeholders,
    })
    .eq("id", parsed.data.id);

  if (error) {
    if (error.code === "23505") {
      return {
        status: "error",
        message: `Kode template "${parsed.data.code}" sudah digunakan template lain.`,
      };
    }
    return {
      status: "error",
      message: "Gagal memperbarui konfigurasi template surat.",
    };
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "letter_template.update",
    entityType: "letter_template",
    entityId: parsed.data.id,
    metadata: {
      templateCode: parsed.data.code,
      templateName: parsed.data.name,
      isActive: parsed.data.isActive,
    },
  });

  revalidatePath("/surat");
  revalidatePath("/pengaturan/audit");

  return {
    status: "success",
    message: `Template "${parsed.data.name}" berhasil diperbarui.`,
  };
}

export async function deleteLetterTemplateAction(
  templateId: string
): Promise<LetterActionState> {
  const profile = await requireRole(["admin"]);

  if (!z.string().uuid().safeParse(templateId).success) {
    return { status: "error", message: "ID template tidak valid." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: template } = await supabase
    .from("letter_templates")
    .select("id, code, name, drive_file_id")
    .eq("id", templateId)
    .maybeSingle();

  if (!template) {
    return { status: "error", message: "Template tidak ditemukan." };
  }

  const { count } = await supabase
    .from("letters")
    .select("id", { count: "exact", head: true })
    .eq("template_id", templateId);

  if ((count ?? 0) > 0) {
    return {
      status: "error",
      message:
        "Template ini sudah memiliki riwayat surat. Nonaktifkan template sebagai gantinya agar arsip tetap utuh.",
    };
  }

  const { error } = await supabase
    .from("letter_templates")
    .delete()
    .eq("id", templateId);

  if (error) {
    return {
      status: "error",
      message: "Gagal menghapus template surat.",
    };
  }

  try {
    const { accessToken } = await getAuthorizedDriveContext();
    await deleteDriveFile({ accessToken, driveFileId: template.drive_file_id });
  } catch {
    // Best effort cleanup pada Drive
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "letter_template.update",
    entityType: "letter_template",
    entityId: template.id,
    metadata: {
      templateCode: template.code,
      templateName: template.name,
      deleted: true,
    },
  });

  revalidatePath("/surat");
  revalidatePath("/pengaturan/audit");

  return {
    status: "success",
    message: `Template "${template.name}" berhasil dihapus.`,
  };
}

export async function saveLetterDraftAction(
  input: z.infer<typeof letterFormInputSchema>
): Promise<LetterActionState> {
  const profile = await requireRole(["admin", "staff_tu"]);

  const parsed = letterFormInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ?? "Data draft surat tidak valid.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { letterId, templateId, letterDate, archiveFolderId, formData } =
    parsed.data;

  if (archiveFolderId && profile.role !== "admin") {
    const { data: canUpload, error: permErr } = await supabase.rpc(
      "can_upload_folder",
      { p_folder_id: archiveFolderId }
    );
    if (permErr || !canUpload) {
      return {
        status: "error",
        message:
          "Anda tidak memiliki izin mengarsipkan surat ke folder tujuan tersebut.",
      };
    }
  }

  const { data: template, error: tplErr } = await supabase
    .from("letter_templates")
    .select("id, code, name, is_active")
    .eq("id", templateId)
    .maybeSingle();

  if (tplErr || !template) {
    return {
      status: "error",
      message: "Template surat tidak ditemukan atau tidak aktif.",
    };
  }

  if (!template.is_active) {
    return {
      status: "error",
      message: "Template surat sudah dinonaktifkan.",
    };
  }

  const { recipientName, subject } = deriveRecipientAndSubject(
    formData,
    template.name
  );

  if (letterId) {
    const { data: existing } = await supabase
      .from("letters")
      .select("id, status")
      .eq("id", letterId)
      .maybeSingle();

    if (!existing) {
      return { status: "error", message: "Draft surat tidak ditemukan." };
    }
    if (existing.status === "final") {
      return {
        status: "error",
        message: "Surat yang sudah final tidak dapat diubah kembali.",
      };
    }

    const { error } = await supabase
      .from("letters")
      .update({
        template_id: template.id,
        template_name_snapshot: template.name,
        template_code_snapshot: template.code,
        letter_date: letterDate,
        recipient_name: recipientName,
        subject,
        form_data: formData,
        archive_folder_id: archiveFolderId ?? null,
      })
      .eq("id", letterId)
      .eq("status", "draft");

    if (error) {
      return {
        status: "error",
        message: "Gagal memperbarui draft surat.",
      };
    }

    await recordAuditLog({
      actorId: profile.id,
      actorName: profile.full_name,
      actorRole: profile.role,
      action: "letter.update_draft",
      entityType: "letter",
      entityId: letterId,
      folderId: archiveFolderId ?? null,
      metadata: {
        templateCode: template.code,
        templateName: template.name,
        recipientName,
      },
    });

    revalidatePath("/surat");
    revalidatePath("/pengaturan/audit");

    return {
      status: "success",
      letterId,
      message: "Draft surat berhasil diperbarui.",
    };
  }

  const { data: inserted, error } = await supabase
    .from("letters")
    .insert({
      template_id: template.id,
      template_name_snapshot: template.name,
      template_code_snapshot: template.code,
      letter_date: letterDate,
      recipient_name: recipientName,
      subject,
      form_data: formData,
      archive_folder_id: archiveFolderId ?? null,
      status: "draft",
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return {
      status: "error",
      message: "Gagal menyimpan draft surat baru.",
    };
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "letter.create_draft",
    entityType: "letter",
    entityId: inserted.id,
    folderId: archiveFolderId ?? null,
    metadata: {
      templateCode: template.code,
      templateName: template.name,
      recipientName,
    },
  });

  revalidatePath("/surat");
  revalidatePath("/pengaturan/audit");

  return {
    status: "success",
    letterId: inserted.id,
    message: "Draft surat berhasil disimpan.",
  };
}

export async function deleteLetterDraftAction(
  letterId: string
): Promise<LetterActionState> {
  const profile = await requireRole(["admin", "staff_tu"]);

  if (!z.string().uuid().safeParse(letterId).success) {
    return { status: "error", message: "ID draft surat tidak valid." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("letters")
    .select("id, status, created_by, template_name_snapshot, recipient_name")
    .eq("id", letterId)
    .maybeSingle();

  if (!existing) {
    return { status: "error", message: "Draft surat tidak ditemukan." };
  }
  if (existing.status === "final") {
    return {
      status: "error",
      message: "Surat yang sudah final tidak dapat dihapus.",
    };
  }
  if (profile.role !== "admin" && existing.created_by !== profile.id) {
    return {
      status: "error",
      message: "Anda hanya dapat menghapus draft surat yang Anda buat sendiri.",
    };
  }

  const { error } = await supabase
    .from("letters")
    .delete()
    .eq("id", letterId)
    .eq("status", "draft");

  if (error) {
    return {
      status: "error",
      message: "Gagal menghapus draft surat.",
    };
  }

  await recordAuditLog({
    actorId: profile.id,
    actorName: profile.full_name,
    actorRole: profile.role,
    action: "letter.delete_draft",
    entityType: "letter",
    entityId: letterId,
    metadata: {
      templateName: existing.template_name_snapshot,
      recipientName: existing.recipient_name,
    },
  });

  revalidatePath("/surat");
  revalidatePath("/pengaturan/audit");

  return {
    status: "success",
    message: "Draft surat berhasil dihapus.",
  };
}
