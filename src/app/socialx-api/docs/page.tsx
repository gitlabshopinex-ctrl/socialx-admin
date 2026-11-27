import { buildOpenApiDocument } from "@/socialx-api/openapi";
import { ROLE_PERMISSIONS, ADMIN_ROLES, ROLE_LABELS } from "@/contracts/rbac";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "SocialX API reference",
};

export default function SocialxApiDocsPage() {
  const doc = buildOpenApiDocument("/socialx-api/v1");
  const paths = Object.entries(doc.paths as Record<string, Record<string, Record<string, unknown>>>);

  return (
    <main className="min-h-screen bg-black px-6 py-10 text-zinc-100">
      <div className="mx-auto max-w-5xl space-y-10">
        <header className="space-y-3 border-b border-zinc-800 pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-socialx-red">SocialX Platform API</p>
          <h1 className="text-3xl font-semibold">Administrative API reference · v1</h1>
          <p className="max-w-3xl text-sm leading-relaxed text-zinc-400">
            Every action performed inside the SocialX Super Admin Control Center is executed by this API. The
            Control Center holds no database credentials: it mints a 60-second HS256 assertion token per request
            and SocialX resolves the required permission from the signed token.
          </p>
          <a
            className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-socialx-red hover:text-white"
            href="/socialx-api/v1/openapi.json"
          >
            Download OpenAPI 3.0 document
          </a>
        </header>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Enforced role permissions</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {ADMIN_ROLES.map((role) => (
              <div key={role} className="rounded-lg border border-zinc-800 bg-zinc-950 p-4">
                <p className="text-sm font-semibold text-white">{ROLE_LABELS[role]}</p>
                <p className="mt-1 text-[11px] text-zinc-500">{ROLE_PERMISSIONS[role].length} permissions</p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {ROLE_PERMISSIONS[role].map((permission) => (
                    <span key={permission} className="rounded bg-zinc-900 px-2 py-1 text-[10px] text-zinc-400">
                      {permission}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-6">
          <h2 className="text-lg font-semibold">Endpoints</h2>
          {paths.map(([path, methods]) => (
            <div key={path} className="rounded-lg border border-zinc-800 bg-zinc-950">
              <div className="border-b border-zinc-800 px-4 py-2 font-mono text-xs text-zinc-300">{path}</div>
              {Object.entries(methods).map(([method, operation]) => (
                <div key={method} className="space-y-3 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-socialx-red/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-socialx-red">
                      {method}
                    </span>
                    <span className="text-sm text-zinc-200">{String(operation.summary ?? "")}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-500">{String(operation.description ?? "")}</p>
                </div>
              ))}
            </div>
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Error responses</h2>
          <div className="overflow-hidden rounded-lg border border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-900 text-zinc-400">
                <tr>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Code</th>
                  <th className="px-4 py-2 font-medium">Meaning</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800 text-zinc-300">
                {[
                  ["401", "unauthorized", "Assertion token missing, expired (60s TTL), or signature invalid"],
                  ["403", "forbidden", "Signed admin role lacks the permission required by the endpoint"],
                  ["400", "validation_failed", "Request body or query parameters failed validation"],
                  ["404", "not_found", "Target resource does not exist on SocialX"],
                  ["409", "conflict", "Illegal state transition or globally disabled feature"],
                  ["429", "rate_limited", "300 administrative requests per minute exceeded"],
                  ["503", "maintenance_mode / emergency_lockdown", "SocialX write operations are globally blocked"],
                ].map(([status, code, meaning]) => (
                  <tr key={`${status}-${code}`}>
                    <td className="px-4 py-2 font-mono text-zinc-400">{status}</td>
                    <td className="px-4 py-2 font-mono">{code}</td>
                    <td className="px-4 py-2 text-zinc-400">{meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
