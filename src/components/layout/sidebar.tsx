"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Building2,
  FileText,
  FolderTree,
  LayoutDashboard,
  MailCheck,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getNavigationForRole, type NavIconKey } from "@/lib/auth/navigation";
import { ROLE_LABELS, type ProfileRecord } from "@/types/database";

const ICON_MAP: Record<NavIconKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  users: Users,
  folders: FolderTree,
  mail: MailCheck,
  fileText: FileText,
  shield: ShieldCheck,
  settings: Settings,
  search: Search,
  barChart: BarChart3,
};

interface SidebarProps {
  profile: ProfileRecord;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ profile, mobileOpen, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const navGroups = getNavigationForRole(profile.role);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <Link
          href="/dashboard"
          onClick={onCloseMobile}
          className="flex items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-white">Admin Sekolah</p>
            <p className="text-xs text-slate-400">Manajemen Dokumen</p>
          </div>
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup menu navigasi"
          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav
        aria-label="Navigasi utama"
        className="flex-1 space-y-6 overflow-y-auto px-3 py-5"
      >
        {navGroups.map((group) => (
          <div key={group.title}>
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.title}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = ICON_MAP[item.icon];
                const cleanHref = item.href.split("?")[0];
                const isActive =
                  pathname === cleanHref ||
                  (cleanHref !== "/dashboard" &&
                    pathname.startsWith(`${cleanHref}/`));

                return (
                  <li key={`${group.title}-${item.label}`}>
                    <Link
                      href={item.href}
                      onClick={onCloseMobile}
                      className={cn(
                        "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400",
                        isActive
                          ? "bg-blue-600 text-white"
                          : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      )}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge ? (
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-medium",
                            isActive
                              ? "bg-blue-500/40 text-white"
                              : "bg-slate-800 text-slate-400"
                          )}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Role & active status summary */}
      <div className="border-t border-slate-800 p-4">
        <div className="rounded-lg bg-slate-800/70 px-3 py-2.5">
          <p className="truncate text-xs font-medium text-slate-100">
            {profile.full_name}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Peran: {ROLE_LABELS[profile.role]}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile & tablet drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
