import type { Metadata } from "next";
import { LoginForm } from "@/components/admin/login-form";
import { Logo } from "@/components/public/brand";
import { config } from "@/lib/config";
export const metadata: Metadata = { title: "Administrator Login", robots: { index: false } };
export default function Page() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4">
      <div className="w-full max-w-sm rounded-lg border border-line bg-white p-8">
        <div className="flex flex-col items-center text-center">
          <Logo className="h-14" />
          <h1 className="mt-4 text-xl font-bold text-navy-900">Administrator Login</h1>
          <p className="mt-1 text-xs text-muted">{config.siteName}</p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
