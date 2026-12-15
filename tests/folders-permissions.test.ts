import { afterAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import {
  buildVisibleFolderTree,
  getVisibleBreadcrumbPath,
  resolveEffectiveFolderPermissions,
} from "@/lib/folders/permissions";
import {
  createCategorySchema,
  createFolderSchema,
  upsertFolderPermissionSchema,
} from "@/lib/folders/schemas";
import type {
  Database,
  EffectiveFolderPermissions,
  FolderPermissionRecord,
  FolderRecord,
} from "@/types/database";

const BASE_FOLDER: Omit<FolderRecord, "id" | "parent_id" | "name"> = {
  category_id: null,
  description: null,
  drive_folder_id: null,
  created_by: "00000000-0000-0000-0000-000000000001",
  is_archived: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("Folder & Category validation schemas", () => {
  it("memvalidasi kategori dan menolak nama terlalu pendek", () => {
    expect(
      createCategorySchema.safeParse({
        name: "Kurikulum",
        description: "Dokumen kurikulum sekolah",
      }).success
    ).toBe(true);

    expect(createCategorySchema.safeParse({ name: "A" }).success).toBe(false);
  });

  it("menolak karakter '/' atau '\\' pada nama folder", () => {
    expect(
      createFolderSchema.safeParse({
        name: "Modul Ajar 2026",
        parentId: null,
      }).success
    ).toBe(true);

    expect(
      createFolderSchema.safeParse({
        name: "Folder/Ilegal",
        parentId: null,
      }).success
    ).toBe(false);

    expect(
      createFolderSchema.safeParse({
        name: "Folder\\Ilegal",
        parentId: null,
      }).success
    ).toBe(false);
  });

  it("menormalkan canManage menjadi view/download/upload = true", () => {
    const parsed = upsertFolderPermissionSchema.safeParse({
      folderId: "11111111-1111-4111-8111-111111111111",
      principalType: "user",
      principalUserId: "22222222-2222-4222-8222-222222222222",
      canView: false,
      canDownload: false,
      canUpload: false,
      canManage: true,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.canView).toBe(true);
      expect(parsed.data.canDownload).toBe(true);
      expect(parsed.data.canUpload).toBe(true);
      expect(parsed.data.canManage).toBe(true);
      expect(parsed.data.principalRole).toBeNull();
    }
  });
});

describe("Folder permission inheritance & tree visibility", () => {
  const root: FolderRecord = {
    ...BASE_FOLDER,
    id: "f-root",
    parent_id: null,
    name: "Akademik",
  };
  const child: FolderRecord = {
    ...BASE_FOLDER,
    id: "f-child",
    parent_id: "f-root",
    name: "Kurikulum",
  };
  const grandchild: FolderRecord = {
    ...BASE_FOLDER,
    id: "f-grand",
    parent_id: "f-child",
    name: "Soal Rahasia",
  };

  const foldersById = new Map<string, FolderRecord>([
    [root.id, root],
    [child.id, child],
    [grandchild.id, grandchild],
  ]);

  const grants: Pick<
    FolderPermissionRecord,
    | "folder_id"
    | "principal_type"
    | "principal_role"
    | "principal_user_id"
    | "can_view"
    | "can_download"
    | "can_upload"
    | "can_manage"
  >[] = [
    {
      folder_id: "f-root",
      principal_type: "role",
      principal_role: "guru",
      principal_user_id: null,
      can_view: true,
      can_download: true,
      can_upload: false,
      can_manage: false,
    },
    // Override eksplisit pada grandchild untuk membatasi role guru
    {
      folder_id: "f-grand",
      principal_type: "role",
      principal_role: "guru",
      principal_user_id: null,
      can_view: false,
      can_download: false,
      can_upload: false,
      can_manage: false,
    },
    // Delegasi khusus user guru-1 pada f-child
    {
      folder_id: "f-child",
      principal_type: "user",
      principal_role: null,
      principal_user_id: "u-guru-1",
      can_view: true,
      can_download: true,
      can_upload: true,
      can_manage: true,
    },
  ];

  it("mewariskan izin induk ke subfolder dan menghormati override pembatasan", () => {
    const guruBiasa = {
      id: "u-guru-2",
      role: "guru" as const,
      is_active: true,
    };

    expect(
      resolveEffectiveFolderPermissions(
        "f-root",
        foldersById,
        grants,
        guruBiasa
      )
    ).toEqual({
      can_view: true,
      can_download: true,
      can_upload: false,
      can_manage: false,
    });

    expect(
      resolveEffectiveFolderPermissions(
        "f-child",
        foldersById,
        grants,
        guruBiasa
      )
    ).toEqual({
      can_view: true,
      can_download: true,
      can_upload: false,
      can_manage: false,
    });

    // Terkena override penolakan eksplisit pada f-grand
    expect(
      resolveEffectiveFolderPermissions(
        "f-grand",
        foldersById,
        grants,
        guruBiasa
      )
    ).toEqual({
      can_view: false,
      can_download: false,
      can_upload: false,
      can_manage: false,
    });
  });

  it("memberikan akses kelola kepada user yang didelegasikan dan menolak user nonaktif", () => {
    const delegatedGuru = {
      id: "u-guru-1",
      role: "guru" as const,
      is_active: true,
    };
    expect(
      resolveEffectiveFolderPermissions(
        "f-child",
        foldersById,
        grants,
        delegatedGuru
      )
    ).toEqual({
      can_view: true,
      can_download: true,
      can_upload: true,
      can_manage: true,
    });

    // User grant pada f-child juga terwarisi ke f-grand meskipun role guru dibatasi
    expect(
      resolveEffectiveFolderPermissions(
        "f-grand",
        foldersById,
        grants,
        delegatedGuru
      )
    ).toEqual({
      can_view: true,
      can_download: true,
      can_upload: true,
      can_manage: true,
    });

    // User nonaktif tidak memiliki akses apa pun
    expect(
      resolveEffectiveFolderPermissions("f-root", foldersById, grants, {
        id: "u-guru-1",
        role: "admin",
        is_active: false,
      })
    ).toEqual({
      can_view: false,
      can_download: false,
      can_upload: false,
      can_manage: false,
    });
  });

  it("tidak membocorkan nama folder induk terlarang pada tree dan breadcrumb", () => {
    // Pengguna hanya diizinkan melihat f-child (bukan f-root)
    const visibleMap = new Map<string, FolderRecord>([[child.id, child]]);
    const permsMap = new Map<string, EffectiveFolderPermissions>([
      [
        child.id,
        {
          can_view: true,
          can_download: false,
          can_upload: false,
          can_manage: false,
        },
      ],
    ]);

    const tree = buildVisibleFolderTree([child], permsMap);
    expect(tree).toHaveLength(1);
    expect(tree[0].folder.id).toBe("f-child");

    const trail = getVisibleBreadcrumbPath("f-child", visibleMap);
    expect(trail.map((f) => f.id)).toEqual(["f-child"]);
  });
});

// Integration test RLS Supabase Fase 2
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasLiveSupabase = Boolean(
  supabaseUrl && supabaseAnonKey && supabaseServiceRoleKey
);

describe.skipIf(!hasLiveSupabase)(
  "Supabase RLS folders & folder_permissions (live)",
  () => {
    const createdUserIds: string[] = [];
    const createdFolderIds: string[] = [];
    const createdCategoryIds: string[] = [];

    const adminClient = hasLiveSupabase
      ? createClient<Database>(supabaseUrl!, supabaseServiceRoleKey!, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null;

    afterAll(async () => {
      if (!adminClient) return;
      // Hapus folder dari anak ke induk untuk menghormati on delete restrict
      for (const id of [...createdFolderIds].reverse()) {
        await adminClient.from("folders").delete().eq("id", id);
      }
      for (const id of createdCategoryIds) {
        await adminClient.from("document_categories").delete().eq("id", id);
      }
      for (const id of createdUserIds) {
        await adminClient.auth.admin.deleteUser(id);
      }
    }, 20_000);

    it("menegakkan isolasi folder, pewarisan izin, override pembatasan, dan delegasi pengelolaan", async () => {
      if (!adminClient) return;

      const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const password = "TestPassword123!";
      const adminEmail = `test-p2-admin-${suffix}@example.com`;
      const guruEmail = `test-p2-guru-${suffix}@example.com`;
      const tuEmail = `test-p2-tu-${suffix}@example.com`;

      const [adminAuth, guruAuth, tuAuth] = await Promise.all([
        adminClient.auth.admin.createUser({
          email: adminEmail,
          password,
          email_confirm: true,
        }),
        adminClient.auth.admin.createUser({
          email: guruEmail,
          password,
          email_confirm: true,
        }),
        adminClient.auth.admin.createUser({
          email: tuEmail,
          password,
          email_confirm: true,
        }),
      ]);

      expect(adminAuth.error).toBeNull();
      expect(guruAuth.error).toBeNull();
      expect(tuAuth.error).toBeNull();

      const adminId = adminAuth.data.user!.id;
      const guruId = guruAuth.data.user!.id;
      const tuId = tuAuth.data.user!.id;
      createdUserIds.push(adminId, guruId, tuId);

      const { error: profilesErr } = await adminClient.from("profiles").insert([
        {
          id: adminId,
          full_name: "Admin Uji P2",
          email: adminEmail,
          role: "admin",
          is_active: true,
        },
        {
          id: guruId,
          full_name: "Guru Uji P2",
          email: guruEmail,
          role: "guru",
          is_active: true,
        },
        {
          id: tuId,
          full_name: "TU Uji P2",
          email: tuEmail,
          role: "staff_tu",
          is_active: true,
        },
      ]);
      expect(profilesErr).toBeNull();

      // Admin membuat kategori dan hierarki folder: root -> child -> grandchild
      const { data: catData, error: catErr } = await adminClient
        .from("document_categories")
        .insert({ name: `Kategori Uji ${suffix}`, is_active: true })
        .select("id")
        .single();
      expect(catErr).toBeNull();
      createdCategoryIds.push(catData!.id);

      const { data: rootFolder, error: rootErr } = await adminClient
        .from("folders")
        .insert({
          name: `Root Uji ${suffix}`,
          parent_id: null,
          category_id: catData!.id,
          created_by: adminId,
        })
        .select("id")
        .single();
      expect(rootErr).toBeNull();
      createdFolderIds.push(rootFolder!.id);

      const { data: childFolder, error: childErr } = await adminClient
        .from("folders")
        .insert({
          name: `Child Uji ${suffix}`,
          parent_id: rootFolder!.id,
          created_by: adminId,
        })
        .select("id")
        .single();
      expect(childErr).toBeNull();
      createdFolderIds.push(childFolder!.id);

      const { data: grandFolder, error: grandErr } = await adminClient
        .from("folders")
        .insert({
          name: `Grandchild Uji ${suffix}`,
          parent_id: childFolder!.id,
          created_by: adminId,
        })
        .select("id")
        .single();
      expect(grandErr).toBeNull();
      createdFolderIds.push(grandFolder!.id);

      // Login sebagai Guru dan Staff TU
      const guruClient = createClient<Database>(
        supabaseUrl!,
        supabaseAnonKey!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const tuClient = createClient<Database>(supabaseUrl!, supabaseAnonKey!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      await guruClient.auth.signInWithPassword({
        email: guruEmail,
        password,
      });
      await tuClient.auth.signInWithPassword({
        email: tuEmail,
        password,
      });

      // 1. Sebelum diberi izin, Guru tidak melihat folder uji sama sekali
      const { data: beforeGrant } = await guruClient
        .from("folders")
        .select("id")
        .in("id", [rootFolder!.id, childFolder!.id, grandFolder!.id]);
      expect(beforeGrant).toEqual([]);

      // 2. Guru ditolak membuat folder root atau kategori baru
      const { error: guruRootErr } = await guruClient.from("folders").insert({
        name: `Ilegal Root ${suffix}`,
        parent_id: null,
        created_by: guruId,
      });
      expect(guruRootErr).not.toBeNull();

      const { error: guruCatErr } = await guruClient
        .from("document_categories")
        .insert({ name: `Kategori Ilegal ${suffix}` });
      expect(guruCatErr).not.toBeNull();

      // 3. Admin memberi izin role guru (view & download) di rootFolder -> terwarisi ke child & grand
      const { error: grantGuruErr } = await adminClient
        .from("folder_permissions")
        .insert({
          folder_id: rootFolder!.id,
          principal_type: "role",
          principal_role: "guru",
          can_view: true,
          can_download: true,
          can_upload: false,
          can_manage: false,
          granted_by: adminId,
        });
      expect(grantGuruErr).toBeNull();

      const { data: inheritedView } = await guruClient
        .from("folders")
        .select("id")
        .in("id", [rootFolder!.id, childFolder!.id, grandFolder!.id]);
      expect(inheritedView?.map((f) => f.id).sort()).toEqual(
        [rootFolder!.id, childFolder!.id, grandFolder!.id].sort()
      );

      // 4. Override pembatasan pada grandFolder untuk role guru -> guru hanya lihat root & child
      const { error: denyGrandErr } = await adminClient
        .from("folder_permissions")
        .insert({
          folder_id: grandFolder!.id,
          principal_type: "role",
          principal_role: "guru",
          can_view: false,
          can_download: false,
          can_upload: false,
          can_manage: false,
          granted_by: adminId,
        });
      expect(denyGrandErr).toBeNull();

      const { data: afterOverride } = await guruClient
        .from("folders")
        .select("id")
        .in("id", [rootFolder!.id, childFolder!.id, grandFolder!.id]);
      expect(afterOverride?.map((f) => f.id).sort()).toEqual(
        [rootFolder!.id, childFolder!.id].sort()
      );

      // 5. Delegasi can_manage untuk user Staff TU pada childFolder
      const { error: delegateTuErr } = await adminClient
        .from("folder_permissions")
        .insert({
          folder_id: childFolder!.id,
          principal_type: "user",
          principal_user_id: tuId,
          can_manage: true,
          granted_by: adminId,
        });
      expect(delegateTuErr).toBeNull();

      // TU bisa membuat subfolder di dalam childFolder
      const { data: tuSubfolder, error: tuSubErr } = await tuClient
        .from("folders")
        .insert({
          name: `Subfolder TU ${suffix}`,
          parent_id: childFolder!.id,
          created_by: tuId,
        })
        .select("id")
        .single();
      expect(tuSubErr).toBeNull();
      createdFolderIds.push(tuSubfolder!.id);

      // TU TIDAK bisa membuat folder root atau subfolder di rootFolder (yang tidak didelegasikan)
      const { error: tuIllegalRootErr } = await tuClient
        .from("folders")
        .insert({
          name: `TU Root Ilegal ${suffix}`,
          parent_id: null,
          created_by: tuId,
        });
      expect(tuIllegalRootErr).not.toBeNull();

      const { error: tuIllegalSubErr } = await tuClient.from("folders").insert({
        name: `TU Sub Root Ilegal ${suffix}`,
        parent_id: rootFolder!.id,
        created_by: tuId,
      });
      expect(tuIllegalSubErr).not.toBeNull();
    }, 20_000);
  }
);
