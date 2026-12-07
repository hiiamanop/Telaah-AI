import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { googleAuthConfigured } from "@/lib/auth/google";
import { safeReturnTo } from "@/lib/auth/session";

const ERROR_MESSAGES: Record<string, string> = {
  config: "Login Google belum dikonfigurasi di server.",
  access_denied: "Akses dibatalkan.",
  state: "Sesi login tidak valid. Silakan coba lagi.",
  token: "Google tidak mengembalikan token yang valid.",
  not_allowed: "Email ini tidak ada di allowlist Telaah.",
  auth_failed: "Login gagal. Silakan coba lagi.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeReturnTo(params.next);
  const configured = googleAuthConfigured();
  const error = params.error ? ERROR_MESSAGES[params.error] : null;

  return (
    <main className="min-h-[100dvh] flex items-center justify-center bg-[#f7f7f8] dark:bg-[#121214] px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black p-7 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-500">
          <ShieldCheck className="w-4 h-4" />
          Telaah v.2
        </div>
        <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-white">
          Masuk ke Telaah
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Gunakan akun Google yang sudah diizinkan. Sesi dan report akan terikat
          ke akun tersebut.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/20 p-3 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {configured ? (
          <Link
            href={`/api/auth/login?next=${encodeURIComponent(next)}`}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-white px-4 py-3 text-sm font-semibold text-white dark:text-slate-950 transition hover:opacity-90"
          >
            Lanjutkan dengan Google
            <ArrowRight className="w-4 h-4" />
          </Link>
        ) : (
          <div className="mt-6 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/20 p-3 text-xs text-amber-800 dark:text-amber-300">
            Set <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>,{" "}
            <code>AUTH_ALLOWED_EMAILS</code>, dan <code>AUTH_SESSION_SECRET</code>{" "}
            di environment server terlebih dahulu.
          </div>
        )}

        <p className="mt-6 text-[11px] leading-relaxed text-slate-500 dark:text-slate-500">
          Telaah adalah alat riset dan edukasi, bukan rekomendasi investasi.
          Dengan masuk, kamu menyetujui bahwa data pasar dapat berasal dari
          sumber publik dan dapat tertunda.
        </p>
      </div>
    </main>
  );
}
