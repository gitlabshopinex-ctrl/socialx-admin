"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminApiError, adminFetch } from "@/admin/api";
import { Button, Card, Input } from "@/admin/ui";

export function LoginForm({ expired }: { expired?: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [phone, setPhone] = useState("014••••273");
  const [resendAfter, setResendAfter] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  useEffect(() => {
    if (resendAfter <= 0) return;
    const timer = window.setTimeout(() => setResendAfter((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendAfter]);

  async function requestCode() {
    setBusy(true);
    setError(null);
    try {
      const result = await adminFetch<{ phone: string; resendAfterSeconds: number }>("/admin-api/auth/request-otp", {
        method: "POST",
      });
      setPhone(result.phone);
      setCodeSent(true);
      setCode("");
      setResendAfter(result.resendAfterSeconds);
    } catch (caught) {
      if (caught instanceof AdminApiError) setError({ message: caught.message, code: caught.code });
      else setError({ message: "Could not request a verification code." });
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!codeSent) return requestCode();
    setBusy(true);
    setError(null);
    try {
      await adminFetch("/admin-api/auth/verify-otp", { method: "POST", body: { code } });
      router.push("/admin/dashboard");
      router.refresh();
    } catch (caught) {
      if (caught instanceof AdminApiError) setError({ message: caught.message, code: caught.code });
      else setError({ message: "Verification failed. Try requesting a new code." });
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
        <label className="text-xs font-medium uppercase tracking-wide text-zinc-500">Admin phone</label>
        <p className="mt-2 rounded-md border border-zinc-800 bg-black px-3 py-2.5 font-mono text-sm text-zinc-200">{phone}</p>
      </div>
      {codeSent ? (
        <div>
          <label className="text-xs font-medium uppercase tracking-wide text-zinc-500">SMS verification code</label>
          <div className="mt-2">
            <Input value={code} onChange={setCode} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" required />
          </div>
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-socialx-red/50 bg-socialx-red/10 px-4 py-3 text-xs text-red-200">
          <p className="font-medium">{error.message}</p>
          {error.code ? <p className="mt-1 font-mono text-[10px] text-red-300/70">code: {error.code}</p> : null}
        </div>
      ) : null}
      <Button type="submit" variant="primary" disabled={busy || (codeSent && !/^\d{6}$/.test(code))} className="w-full">
        {busy ? "Please wait…" : codeSent ? "Verify code and sign in" : "Send sign-in code"}
      </Button>
      {codeSent ? (
        <div className="flex items-center justify-between text-xs text-zinc-500">
          <span>Code requested. It expires in 5 minutes.</span>
          <button type="button" onClick={requestCode} disabled={busy || resendAfter > 0} className="text-zinc-300 underline disabled:no-underline disabled:opacity-50">
            {resendAfter > 0 ? `Resend in ${resendAfter}s` : "Resend code"}
          </button>
        </div>
      ) : null}
      <p className="text-[11px] leading-relaxed text-zinc-600">
        A one-time code is sent by SMS. Codes expire after 5 minutes and are limited to 5 attempts. Sessions expire
        after 30 minutes of inactivity (8h absolute); no privileged SocialX token is stored in the browser.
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
          <p className="text-xs text-zinc-500">External control center · phone verification</p>
        </div>
      </div>
      <LoginForm expired={expired} />
    </Card>
  );
}
