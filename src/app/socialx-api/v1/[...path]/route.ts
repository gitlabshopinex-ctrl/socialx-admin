import type { NextRequest } from "next/server";
import { handleSocialxRequest } from "@/socialx-api/router";

export const dynamic = "force-dynamic";

/**
 * Catch-all entrypoint for the SocialX platform API.
 * All administrative traffic from the Super Admin Control Center lands here and
 * is authenticated/authorized before any SocialX data is touched.
 */
async function handler(request: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await context.params;
  return handleSocialxRequest(request, path);
}

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
