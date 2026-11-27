import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { resolveAccess } from "@/admin/auth";
import { ConsoleShell } from "@/admin/components/console-shell";

export const dynamic = "force-dynamic";

/**
 * Server-side session gate for every console page. Unauthorized visitors are
 * redirected before any SocialX data is requested; each /admin-api handler
 * re-checks the session independently.
 */
export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const access = await resolveAccess();
  if (!access) redirect("/admin/login");

  return (
    <ConsoleShell
      session={{
        id: access.admin.id,
        email: access.admin.email,
        name: access.admin.name,
        role: access.admin.role,
        permissions: access.admin.permissions,
        openAccess: access.openAccess,
      }}
    >
      {children}
    </ConsoleShell>
  );
}
