import { db } from "@/db";
import { sql } from "drizzle-orm";
import { resolveSocialxBaseUrl } from "@/admin/config";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await db.execute(sql`select 1`);
    return Response.json({
      ok: true,
      service: "socialx-super-admin-control-center",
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
