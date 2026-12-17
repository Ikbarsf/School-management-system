import type { AppRole } from "@/types/database";

export type NavIconKey =
  | "dashboard"
  | "users"
  | "folders"
  | "mail"
  | "fileText"
  | "shield"
  | "settings"
  | "search"
  | "barChart";

export interface RoleNavItem {
  label: string;
  href: string;
  icon: NavIconKey;
  badge?: string;
}

export interface RoleNavGroup {
  title: string;
  items: RoleNavItem[];
}

export function isNavItemActive(
  itemHref: string,
  pathname: string,
  currentSearchParams: Pick<URLSearchParams, "get"> | null,
  allHrefsInMenu: readonly string[]
): boolean {
  const [itemPath, itemQuery] = itemHref.split("?");

  if (itemQuery) {
    if (pathname !== itemPath) return false;
    const expected = new URLSearchParams(itemQuery);
    for (const [key, value] of expected.entries()) {
      if (currentSearchParams?.get(key) !== value) {
        return false;
      }
    }
    return true;
  }

  const pathMatches =
    pathname === itemPath ||
    (itemPath !== "/dashboard" && pathname.startsWith(`${itemPath}/`));

  if (!pathMatches) return false;

  const hasMoreSpecificSiblingMatch = allHrefsInMenu.some((otherHref) => {
    if (otherHref === itemHref) return false;
    const [otherPath, otherQuery] = otherHref.split("?");
    if (otherPath !== itemPath || !otherQuery) return false;
    return isNavItemActive(
      otherHref,
      pathname,
      currentSearchParams,
      allHrefsInMenu
    );
  });

  return !hasMoreSpecificSiblingMatch;
}

export function getNavigationForRole(role: AppRole): RoleNavGroup[] {
  switch (role) {
    case "admin":
      return [
        {
          title: "Menu Utama",
          items: [
            { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
            { label: "Folder Sekolah", href: "/dokumen", icon: "folders" },
            { label: "Template & Arsip Surat", href: "/surat", icon: "mail" },
          ],
        },
        {
          title: "Administrasi",
          items: [
            {
              label: "Manajemen Pengguna",
              href: "/admin/users",
              icon: "users",
            },
            {
              label: "Kategori Dokumen",
              href: "/admin/categories",
              icon: "fileText",
            },
            {
              label: "Audit Log",
              href: "/pengaturan/audit",
              icon: "shield",
            },
            {
              label: "Pengaturan & Drive",
              href: "/pengaturan/sistem",
              icon: "settings",
            },
          ],
        },
      ];

    case "guru":
      return [
        {
          title: "Menu Guru",
          items: [
            { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
            { label: "Dokumen Sekolah", href: "/dokumen", icon: "folders" },
            {
              label: "Pencarian Dokumen",
              href: "/dokumen?tab=cari",
              icon: "search",
            },
          ],
        },
      ];

    case "staff_tu":
      return [
        {
          title: "Menu Tata Usaha",
          items: [
            { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
            {
              label: "Dokumen Administrasi",
              href: "/dokumen",
              icon: "folders",
            },
            { label: "Surat Keluar & Arsip", href: "/surat", icon: "mail" },
          ],
        },
      ];

    case "kepala_sekolah":
      return [
        {
          title: "Menu Pengawasan",
          items: [
            {
              label: "Dashboard Pengawasan",
              href: "/dashboard",
              icon: "dashboard",
            },
            {
              label: "Dokumen Diizinkan",
              href: "/dokumen",
              icon: "folders",
            },
            {
              label: "Arsip Surat Diizinkan",
              href: "/surat",
              icon: "fileText",
            },
            {
              label: "Laporan Ringkasan",
              href: "/pengaturan/laporan",
              icon: "barChart",
            },
          ],
        },
      ];
  }
}
