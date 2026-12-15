import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Akses Ditolak",
};

export default function AksesDitolakPage() {
  return (
    <div className="mx-auto max-w-lg py-12">
      <Card className="border-red-200">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">
            Akses Ditolak (403)
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Peran atau izin akun Anda tidak memiliki kewenangan untuk membuka
            halaman ini.
          </p>
          <Link
            href="/dashboard"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Kembali ke Dashboard
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
