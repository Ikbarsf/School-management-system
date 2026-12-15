"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import {
  createCategorySchema,
  updateCategorySchema,
} from "@/lib/folders/schemas";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface CategoryMutationState {
  status: "idle" | "success" | "error";
  message: string | null;
}

export async function createCategoryAction(
  _prevState: CategoryMutationState,
  formData: FormData
): Promise<CategoryMutationState> {
  await requireRole(["admin"]);

  const parsed = createCategorySchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Data kategori tidak valid.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("document_categories").insert({
    name: parsed.data.name,
    description: parsed.data.description,
    is_active: true,
  });

  if (error) {
    const isDuplicate = error.code === "23505";
    return {
      status: "error",
      message: isDuplicate
        ? "Nama kategori tersebut sudah ada."
        : "Gagal menambahkan kategori dokumen.",
    };
  }

  revalidatePath("/admin/categories");
  revalidatePath("/dokumen");

  return {
    status: "success",
    message: `Kategori "${parsed.data.name}" berhasil ditambahkan.`,
  };
}

export async function updateCategoryAction(
  _prevState: CategoryMutationState,
  formData: FormData
): Promise<CategoryMutationState> {
  await requireRole(["admin"]);

  const parsed = updateCategorySchema.safeParse({
    categoryId: formData.get("categoryId"),
    name: formData.get("name"),
    description: formData.get("description"),
    isActive: formData.get("isActive") === "true",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ??
        "Data pembaruan kategori tidak valid.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("document_categories")
    .update({
      name: parsed.data.name,
      description: parsed.data.description,
      is_active: parsed.data.isActive,
    })
    .eq("id", parsed.data.categoryId);

  if (error) {
    const isDuplicate = error.code === "23505";
    return {
      status: "error",
      message: isDuplicate
        ? "Nama kategori tersebut sudah digunakan."
        : "Gagal memperbarui kategori dokumen.",
    };
  }

  revalidatePath("/admin/categories");
  revalidatePath("/dokumen");

  return {
    status: "success",
    message: `Kategori "${parsed.data.name}" berhasil diperbarui.`,
  };
}
