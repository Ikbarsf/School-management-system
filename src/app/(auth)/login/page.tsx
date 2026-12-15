import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hasPublicSupabaseEnv } from "@/lib/env";
import { resolveCurrentSession } from "@/lib/auth/session";
import { sanitizeInternalNextPath } from "@/lib/auth/schemas";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Masuk",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { next, reason } = await searchParams;
  const isConfigured = hasPublicSupabaseEnv();

  if (isConfigured) {
    const session = await resolveCurrentSession();
    if (session.status === "authenticated") {
      redirect(sanitizeInternalNextPath(next));
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">
            Sistem Administrasi Sekolah
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Masuk menggunakan akun sekolah yang didaftarkan oleh Admin
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Masuk ke Portal</CardTitle>
            <CardDescription>
              Gunakan email dan kata sandi akun sekolah Anda.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <LoginForm
              nextPath={next ? sanitizeInternalNextPath(next) : undefined}
              reason={reason}
              isConfigured={isConfigured}
            />
          </CardContent>

          <CardFooter className="bg-slate-50/70 text-xs text-slate-500">
            Tidak ada pendaftaran mandiri. Hubungi Admin sekolah apabila Anda
            belum memiliki akun atau memerlukan aktivasi ulang.
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
