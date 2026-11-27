/**
 * SocialX Website Registry API routes.
 *
 * Website API keys are issued, updated, rotated and revoked by the SocialX
 * Operator (Admin / Super Admin). A website identifies itself by the API key
 * it holds — never by self-described identity or scope claims.
 */
import { z } from "zod";
import { PERMISSIONS } from "@/contracts/rbac";
import { ApiFailure, type AdminContext } from "./policy";
import type { RouteDefinition } from "./router";
import * as websites from "./website-service";
import { resolveSocialxBaseUrl } from "@/admin/config";

const noBody = z.object({}).passthrough();

const createSchema = z.object({
  name: z.string().min(2, "Website name must be at least 2 characters").max(120),
  origin: z.string().max(200).default(""),
  permissions: z.array(z.string()).min(1, "Select at least one permission"),
});

const updateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  origin: z.string().max(200).optional(),
  permissions: z.array(z.string()).min(1).optional(),
});

const statusSchema = z.object({ status: z.enum(["active", "revoked"]) });

function mutation(action: string, targetId: string, summary: string, effect: Record<string, unknown> = {}) {
  return { ok: true as const, action, targetType: "website", targetId, summary, effect };
}

export const WEBSITE_ROUTES: RouteDefinition[] = [
  {
    method: "GET",
    path: "websites/summary",
    permission: "websites:read",
    mutating: false,
    summary: "Website registry totals and request counters.",
    bodySchema: noBody,
    handler: () => websites.getWebsiteSummary(),
  },
  {
    method: "GET",
    path: "websites",
    permission: "websites:read",
    mutating: false,
    summary: "List all registered websites (masked key prefixes only — the plaintext key is shown once at creation time).",
    bodySchema: noBody,
    handler: ({ request }) => websites.listWebsites(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "websites",
    permission: "websites:write",
    mutating: true,
    summary: "Create a website and issue its two-key pair: the socialx API Base URL + a named API Key (returned once).",
    bodySchema: createSchema,
    handler: async ({ body, ctx }) => {
      const input = createSchema.parse(body);
      const result = await websites.createWebsite(input, ctx);
      return {
        ...mutation(
          "website.create",
          result.website.id,
          `Website "${result.website.name}" created with an API key`,
          {
            websiteId: result.website.id,
            name: result.website.name,
            origin: result.website.origin,
            permissionsCount: Array.isArray(result.website.permissions) ? result.website.permissions.length : 0,
          },
        ),
        oneTimeKey: result.oneTimeKey,
        apiKeyPrefix: result.website.apiKeyPrefix,
        baseUrlNote: "The website receives the SocialX API Base URL (public) together with this API Key (secret, shown only once).",
      };
    },
  },
  {
    method: "GET",
    path: "websites/:id/connection",
    permission: "websites:read",
    mutating: false,
    summary:
      "Live connection status for one website: connected state, granted vs missing permissions, and a real probe of every read-only endpoint reporting which work and which do not.",
    bodySchema: noBody,
    handler: async ({ params, request, ctx }) => {
      const { ROUTES } = await import("./router");
      const baseUrl = resolveSocialxBaseUrl(new URL(request.url).origin);
      const probeRoutes = ROUTES.filter((r) => r.method === "GET").map((r) => ({
        method: r.method,
        path: r.path,
        permission: r.permission,
        mutating: r.mutating,
        summary: r.summary,
      }));

      const probe = async (route: { method: string; path: string; permission: string | null; mutating: boolean; summary: string }) => {
        const started = Date.now();
        try {
          // Probe through the real SocialX router with the admin's own context so
          // the outcome reflects genuine enforcement, not a simulated table.
          const { handleSocialxRequest } = await import("./router");
          const { NextRequest } = await import("next/server");
          // Parameterised endpoints are probed with a syntactically valid but
          // non-existent id. A 404 proves the endpoint itself is reachable and
          // authorised; a 400 means the endpoint enforces extra required input.
          const probeId = "00000000-0000-4000-8000-000000000000";
          const segments = route.path.split("/").map((seg) => (seg.startsWith(":") ? probeId : seg));
          const query = new URLSearchParams({ page: "1", pageSize: "1" });
          if (route.path.includes("messages") || route.path.includes("review")) {
            query.set("reason", "socialx automated connection health probe");
            query.set("justification", "socialx automated connection health probe");
          }
          const probeUrl = `${baseUrl}/${segments.join("/")}?${query.toString()}`;
          const probeRequest = new NextRequest(probeUrl, {
            method: "GET",
            headers: {
              authorization: request.headers.get("authorization") ?? "",
              "x-forwarded-for": ctx.ip,
              "user-agent": "socialx-connection-probe",
            },
          });
          const response = await handleSocialxRequest(probeRequest, segments);
          let code: string | null = null;
          if (response.status >= 400) {
            try {
              const payload = (await response.clone().json()) as { error?: { code?: string } };
              code = payload?.error?.code ?? null;
            } catch {
              code = null;
            }
          }
          return { status: response.status, code, latencyMs: Date.now() - started };
        } catch (error) {
          return {
            status: 0,
            code: error instanceof Error ? error.name : "probe_failed",
            latencyMs: Date.now() - started,
          };
        }
      };

      return websites.getConnectionStatus(params.id, [...PERMISSIONS], probeRoutes, probe);
    },
  },
  {
    method: "GET",
    path: "websites/:id",
    permission: "websites:read",
    mutating: false,
    summary: "Website detail: metadata, permission scope, recent request log and activity stats.",
    bodySchema: noBody,
    handler: ({ params }) => websites.getWebsite(params.id),
  },
  {
    method: "PATCH",
    path: "websites/:id",
    permission: "websites:write",
    mutating: true,
    summary: "Update a website's name, origin or permission scope.",
    bodySchema: updateSchema,
    handler: async ({ params, body, ctx }) => {
      const input = updateSchema.parse(body);
      const row = await websites.updateWebsite(params.id, input, ctx);
      return mutation("website.update", row.id, `Website "${row.name}" updated`, {
        websiteId: row.id,
        permissionsCount: Array.isArray(row.permissions) ? row.permissions.length : 0,
      });
    },
  },
  {
    method: "POST",
    path: "websites/:id/rotate-key",
    permission: "websites:write",
    mutating: true,
    summary: "Rotate the website's API key and return the new plaintext key once (old key stops working immediately).",
    bodySchema: noBody,
    handler: async ({ params, ctx }) => {
      const { website, oneTimeKey } = await websites.rotateWebsiteKey(params.id, ctx);
      return {
        ...mutation("website.rotate_key", website.id, `API key rotated for "${website.name}"`, {
          websiteId: website.id,
          apiKeyPrefix: website.apiKeyPrefix,
        }),
        oneTimeKey,
      };
    },
  },
  {
    method: "POST",
    path: "websites/:id/revoke",
    permission: "websites:write",
    mutating: true,
    summary: "Revoke a website's API key. The key stops working immediately; the website can be reactivated.",
    bodySchema: noBody,
    handler: async ({ params, ctx }) => {
      const row = await websites.setWebsiteStatus(params.id, "revoked", ctx);
      return mutation("website.revoke", row.id, `Website "${row.name}" revoked`, {
        websiteId: row.id,
        status: "revoked",
      });
    },
  },
  {
    method: "POST",
    path: "websites/:id/activate",
    permission: "websites:write",
    mutating: true,
    summary: "Reactivate a previously revoked website's API key.",
    bodySchema: noBody,
    handler: async ({ params, ctx }) => {
      const row = await websites.setWebsiteStatus(params.id, "active", ctx);
      return mutation("website.activate", row.id, `Website "${row.name}" reactivated`, {
        websiteId: row.id,
        status: "active",
      });
    },
  },
];
