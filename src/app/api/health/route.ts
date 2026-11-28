import { db } from "@/db";
import { sql } from "drizzle-orm";
import { adminOtpChallenges, adminUsers } from "@/db/schema";
import { resolveSocialxBaseUrl } from "@/admin/config";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await db.execute(sql`select 1`);
    const readiness = await db.execute(sql`
      select
        to_regclass('public.admin_otp_challenges') is not null as otp_table,
        exists (
          select 1 from ${adminUsers}
          where ${adminUsers.role} = 'super_admin' and ${adminUsers.status} = 'active'
        ) as active_super_admin
    `);
    const ready = readiness.rows[0] as { otp_table: boolean; active_super_admin: boolean };
    const otpReady = ready.otp_table;
    const adminReady = ready.active_super_admin;
    if (!otpReady || !adminReady) {
      return Response.json({ ok: false, checks: { database: true, otpTable: otpReady, activeSuperAdmin: adminReady } }, { status: 503 });
    }
    return Response.json({
      ok: true,
      service: "socialx-super-admin-control-center",
      checks: { database: true, otpTable: true, activeSuperAdmin: true },
      socialxApiBaseUrl: resolveSocialxBaseUrl(new URL(request.url).origin),
      time: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[health] database check failed", {
      name: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message : String(error),
      cause: error instanceof Error && error.cause instanceof Error
        ? { name: error.cause.name, message: error.cause.message }
        : error instanceof Error ? error.cause : undefined,
    });
    return Response.json({ ok: false }, { status: 500 });
  }
}
