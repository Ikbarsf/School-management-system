"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Info, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loginAction, type LoginActionState } from "./actions";

interface LoginFormProps {
  nextPath?: string;
  reason?: string;
  isConfigured: boolean;
}

const INITIAL_STATE: LoginActionState = { error: null };

export function LoginForm({ nextPath, reason, isConfigured }: LoginFormProps) {
  const [state, formAction, isPending] = React.useActionState(
    loginAction,
    INITIAL_STATE
  );

  return (
    <form action={formAction} className="space-y-4">
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

      {!isConfigured || reason === "unconfigured" ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <span>
            Environment Supabase belum dikonfigurasi. Lengkapi{" "}
            <code className="font-mono">.env.local</code> terlebih dahulu sesuai
            panduan di <code className="font-mono">README.md</code>.
          </span>
        </div>
      ) : null}

      {reason === "inactive" ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
            aria-hidden="true"
          />
          <span>
            Sesi dihentikan karena akun Anda berstatus nonaktif. Hubungi Admin
            sekolah.
          </span>
        </div>
      ) : null}

      {reason === "no_profile" ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
            aria-hidden="true"
          />
          <span>
            Profil pengguna belum terdaftar di sistem. Hubungi Admin sekolah.
          </span>
        </div>
      ) : null}

      {reason === "logged_out" && !state.error ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <span>Anda telah berhasil keluar dari portal.</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor="email"
          className="block text-sm font-medium text-slate-700"
        >
          Alamat Email
        </label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="nama@sekolah.sch.id"
          disabled={isPending || !isConfigured}
          required
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="password"
          className="block text-sm font-medium text-slate-700"
        >
          Kata Sandi
        </label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Minimal 8 karakter"
          disabled={isPending || !isConfigured}
          required
        />
      </div>

      {state.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
            aria-hidden="true"
          />
          <span>{state.error}</span>
        </div>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        disabled={isPending || !isConfigured}
      >
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Memeriksa akun...</span>
          </>
        ) : (
          <>
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>Masuk</span>
          </>
        )}
      </Button>
    </form>
  );
}
