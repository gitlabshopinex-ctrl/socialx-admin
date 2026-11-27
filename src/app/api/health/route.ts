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
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
