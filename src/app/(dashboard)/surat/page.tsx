import type { Metadata } from "next";
import { MailCheck } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Persuratan TU",
};

export default async function SuratPage() {
  await requireRole(["admin", "staff_tu", "kepala_sekolah"]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Persuratan Tata Usaha
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Pembuatan surat resmi dari template DOCX dan pengelolaan arsip surat
            keluar.
          </p>
        </div>
        <Badge variant="neutral">Direncanakan: Fase 5</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Generator &amp; Arsip Surat</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={MailCheck}
            title="Modul Persuratan TU belum aktif"
            description="Pengelolaan template placeholder DOCX, penomoran surat otomatis tanpa duplikasi, dan arsip surat akan dibangun pada Fase 5 setelah fondasi folder dan Google Drive siap."
          />
        </CardContent>
      </Card>
    </div>
  );
}
