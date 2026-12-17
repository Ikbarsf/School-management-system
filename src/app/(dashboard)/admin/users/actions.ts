"use server";

import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/audit/service";
import { requireRole } from "@/lib/auth/session";
import { createUserSchema, updateUserSchema } from "@/lib/auth/schemas";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface UserMutationState {
  status: "idle" | "success" | "error";
  message: string | null;
}

export async function createUserAction(
  _prevState: UserMutationState,
  formData: FormData
): Promise<UserMutationState> {
  const currentAdmin = await requireRole(["admin"]);

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      status: "error",
      message: "SUPABASE_SERVICE_ROLE_KEY belum diisi pada environment server.",
    };
  }

  const parsed = createUserSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    role: formData.get("role"),
    isActive: formData.get("isActive") !== "false",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ?? "Data pengguna baru tidak valid.",
    };
  }

  const admin = createAdminSupabaseClient();

  const { data: createdAuth, error: authError } =
    await admin.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
    });

  if (authError || !createdAuth.user) {
    const msg = authError?.message?.toLowerCase() ?? "";
    if (msg.includes("already") || msg.includes("registered")) {
      return {
        status: "error",
        message: "Email tersebut sudah terdaftar pada sistem.",
      };
    }
    return {
      status: "error",
      message: "Gagal membuat akun autentikasi pengguna.",
    };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: createdAuth.user.id,
    full_name: parsed.data.fullName,
    email: parsed.data.email,
    role: parsed.data.role,
    is_active: parsed.data.isActive,
  });

  if (profileError) {
    // Kompensasi: hapus user Auth bila penyimpanan profil gagal
    await admin.auth.admin.deleteUser(createdAuth.user.id);
    return {
      status: "error",
      message: "Gagal menyimpan profil pengguna. Perubahan dibatalkan.",
    };
  }

  await recordAuditLog({
    actorId: currentAdmin.id,
    actorName: currentAdmin.full_name,
    actorRole: currentAdmin.role,
    action: "user.create",
    entityType: "profile",
    entityId: createdAuth.user.id,
    metadata: {
      targetName: parsed.data.fullName,
      targetRole: parsed.data.role,
      isActive: parsed.data.isActive,
    },
  });

  revalidatePath("/admin/users");

  return {
    status: "success",
    message: `Akun ${parsed.data.fullName} berhasil dibuat.`,
  };
}

export async function updateUserAction(
  _prevState: UserMutationState,
  formData: FormData
): Promise<UserMutationState> {
  const currentAdmin = await requireRole(["admin"]);

  const parsed = updateUserSchema.safeParse({
    userId: formData.get("userId"),
    fullName: formData.get("fullName"),
    role: formData.get("role"),
    isActive: formData.get("isActive") === "true",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ?? "Data pembaruan profil tidak valid.",
    };
  }

  if (
    parsed.data.userId === currentAdmin.id &&
    (!parsed.data.isActive || parsed.data.role !== "admin")
  ) {
    const supabase = await createServerSupabaseClient();
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("is_active", true)
      .neq("id", currentAdmin.id);

    if (!count || count < 1) {
      return {
        status: "error",
        message:
          "Tidak dapat menonaktifkan atau mengubah role satu-satunya Admin aktif.",
      };
    }
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: parsed.data.fullName,
      role: parsed.data.role,
      is_active: parsed.data.isActive,
    })
    .eq("id", parsed.data.userId);

  if (error) {
    return {
      status: "error",
      message: error.message.includes("Admin aktif")
        ? error.message
        : "Gagal memperbarui data pengguna.",
    };
  }

  await recordAuditLog({
    actorId: currentAdmin.id,
    actorName: currentAdmin.full_name,
    actorRole: currentAdmin.role,
    action: "user.update",
    entityType: "profile",
    entityId: parsed.data.userId,
    metadata: {
      targetName: parsed.data.fullName,
      targetRole: parsed.data.role,
      isActive: parsed.data.isActive,
    },
  });

  revalidatePath("/admin/users");

  return {
    status: "success",
    message: `Profil ${parsed.data.fullName} berhasil diperbarui.`,
  };
}
