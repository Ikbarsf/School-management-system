"use client";

import { LogOut, Menu } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS, type ProfileRecord } from "@/types/database";

interface HeaderProps {
  profile: ProfileRecord;
  onOpenMobileMenu: () => void;
}

export function Header({ profile, onOpenMobileMenu }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div>
          <p className="text-sm font-semibold text-slate-900">
            Portal Administrasi Sekolah
          </p>
          <p className="hidden text-xs text-slate-500 sm:block">
            {profile.email}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Badge variant="info" className="hidden sm:inline-flex">
          {ROLE_LABELS[profile.role]}
        </Badge>

        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </form>
      </div>
    </header>
  );
}
