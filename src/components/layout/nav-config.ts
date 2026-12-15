import type { LucideIcon } from "lucide-react";
import {
  FileText,
  FolderTree,
  LayoutDashboard,
  MailCheck,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const PHASE0_NAVIGATION: NavGroup[] = [
  {
    title: "Menu Utama",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
      },
      {
        label: "Folder & Dokumen",
        href: "/dokumen",
        icon: FolderTree,
      },
      {
        label: "Persuratan TU",
        href: "/surat",
        icon: MailCheck,
      },
    ],
  },
  {
    title: "Administrasi (Preview)",
    items: [
      {
        label: "Manajemen Pengguna",
        href: "/pengaturan/pengguna",
        icon: Users,
        badge: "Fase 1",
      },
      {
        label: "Audit Log",
        href: "/pengaturan/audit",
        icon: ShieldCheck,
        badge: "Fase 4",
      },
      {
        label: "Pengaturan & Drive",
        href: "/pengaturan/sistem",
        icon: Settings,
        badge: "Fase 3",
      },
      {
        label: "Template Surat",
        href: "/surat",
        icon: FileText,
        badge: "Fase 5",
      },
    ],
  },
];
