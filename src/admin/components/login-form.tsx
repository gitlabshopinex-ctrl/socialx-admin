"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AdminApiError, adminFetch } from "@/admin/api";
import { Button, Card, Input } from "@/admin/ui";

export function LoginForm({ expired }: { expired?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string; missing?: string[] } | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await adminFetch("/admin-api/auth/login", { method: "POST", body: { email, password } });
      router.push("/admin/dashboard");
      router.refresh();
    } catch (caught) {
      if (caught instanceof AdminApiError) {
        setError({ message: caught.message, code: caught.code, missing: caught.missing });
      } else {
        setError({ message: "Login failed. Check the Admin Console backend logs." });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {expired ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Your administrator session expired. Please sign in again.
        </div>
      ) : null}
      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-zinc-500">Admin email</label>
        <div className="mt-2">
          <Input value={email} onChange={setEmail} type="email" placeholder="socialxadmin@gmail.com" required />
        </div>
      </div>
      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-zinc-500">Password</label>
        <div className="mt-2">
          <Input value={password} onChange={setPassword} type="password" placeholder="••••••••••" required />
        </div>
      </div>
      {error ? (
        <div className="rounded-lg border border-socialx-red/50 bg-socialx-red/10 px-4 py-3 text-xs text-red-200">
          <p className="font-medium">{error.message}</p>
          {error.code ? <p className="mt-1 font-mono text-[10px] text-red-300/70">code: {error.code}</p> : null}
        </div>
      ) : null}
      <Button type="submit" variant="primary" disabled={busy} className="w-full">
        {busy ? "Verifying credentials…" : "Sign in to control center"}
      </Button>
      <p className="text-[11px] leading-relaxed text-zinc-600">
        Sessions are server-side, expire after 30 minutes of inactivity (8h absolute) and are rate limited after 5
        failed attempts. No privileged SocialX token is ever stored in the browser.
      </p>
    </form>
  );
}

export function LoginCard({ expired }: { expired?: boolean }) {
  return (
    <Card className="w-full max-w-md p-8">
      <div className="mb-8 flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-lg bg-socialx-red text-sm font-bold text-white">SX</span>
        <div>
          <p className="text-sm font-semibold text-white">SocialX Super Admin</p>
          <p className="text-xs text-zinc-500">External control center</p>
        </div>
      </div>
      <LoginForm expired={expired} />
    </Card>
  );
}
