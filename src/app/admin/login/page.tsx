import { redirect } from "next/navigation";
import { openAccessEnabled, readSession } from "@/admin/auth";
import { LoginCard } from "@/admin/components/login-form";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  if (openAccessEnabled()) redirect("/admin/dashboard");
  const session = await readSession();
  if (session) redirect("/admin/dashboard");

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="flex items-center justify-center px-6 py-14">
        <div className="w-full max-w-md">
          <LoginCard expired={expired === "1"} />
        </div>
      </section>
      <section className="hidden border-l border-socialx-border bg-socialx-surface px-10 py-14 lg:flex lg:flex-col lg:justify-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-socialx-red">Architecture</p>
        <h1 className="mt-4 text-2xl font-semibold text-white">Admin Console → Admin Backend → SocialX API</h1>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-zinc-400">
          This website is a separate application. It holds no SocialX database credentials: every read and mutation is
          performed by the SocialX platform API using a short-lived signed assertion token minted by this console.
        </p>
        <ul className="mt-8 space-y-3 text-sm text-zinc-400">
          {[
            ["1", "Admin Console (this browser app)", "Server-side sessions, CSRF, role-based UI"],
            ["2", "Admin backend (/admin-api)", "Permission checks, audit logs, assertion token minting"],
            ["3", "SocialX API (/socialx-api/v1)", "Independent enforcement of permissions, feature flags, lockdown"],
            ["4", "SocialX data & storage", "Only reachable by the SocialX backend"],
          ].map(([step, title, detail]) => (
            <li key={step} className="flex gap-4 rounded-lg border border-socialx-border bg-black/40 p-4">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-socialx-red/15 text-xs font-bold text-socialx-red">
                {step}
              </span>
              <div>
                <p className="text-sm font-medium text-white">{title}</p>
                <p className="mt-1 text-xs text-zinc-500">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-[11px] text-zinc-600">
          Sign in with a one-time code sent to the configured administrator phone. The code expires after five minutes
          and is verified server-side before a session is created.
        </p>
      </section>
    </main>
  );
}
