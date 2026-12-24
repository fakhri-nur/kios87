import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { LoginForm } from "@/components/auth/LoginForm";
import { isSupabaseConfigured } from "@/lib/auth";

interface LoginPageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-white">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Login Admin Kios87</h1>
          <p className="mt-1 text-xs text-slate-500">
            Masuk menggunakan akun Supabase Auth untuk mengelola kasir dan stok.
          </p>
        </div>

        <LoginForm
          nextPath={rawNext}
          supabaseConfigured={isSupabaseConfigured()}
        />

        <div className="mt-5 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-teal-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Katalog Publik
          </Link>
        </div>
      </div>
    </div>
  );
}
