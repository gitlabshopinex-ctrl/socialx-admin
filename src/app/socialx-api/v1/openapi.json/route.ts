import { buildOpenApiDocument } from "@/socialx-api/openapi";

export const dynamic = "force-dynamic";

/** Machine-readable OpenAPI 3.0 contract for the SocialX administrative API. */
export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const baseUrl = `${origin}/socialx-api/v1`;
  return Response.json(buildOpenApiDocument(baseUrl), {
    headers: { "cache-control": "no-store", "access-control-allow-origin": origin },
  });
}
