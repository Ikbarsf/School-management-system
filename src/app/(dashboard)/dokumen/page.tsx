import type { Metadata } from "next";
import { FolderTree } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireActiveProfile } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/types/database";

export const metadata: Metadata = {
  title: "Folder & Dokumen",
};

export default async function DokumenPage() {
  const profile = await requireActiveProfile();

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Folder &amp; Dokumen Sekolah
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Menampilkan folder yang dapat diakses oleh peran{" "}
            {ROLE_LABELS[profile.role]}.
          </p>
        </div>
        <Badge variant="neutral">Direncanakan: Fase 2 &amp; Fase 4</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Struktur Folder Sekolah</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={FolderTree}
            title="Modul Folder & Dokumen belum aktif"
            description="Struktur folder, pewarisan permission role/pengguna, serta penyimpanan berkas ke Google Drive pusat akan diimplementasikan secara bertahap pada Fase 2, 3, dan 4."
          />
        </CardContent>
      </Card>
    </div>
  );
}
