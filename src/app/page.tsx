import Link from "next/link";

export const dynamic = "force-dynamic";

const LAYERS = [
  {
    title: "SocialX Super Admin Control Center",
    detail:
      "This website. Separate frontend, separate login, separate backend, separate permission system and separate audit logs.",
    accent: "text-socialx-red",
  },
  {
    title: "Admin backend (/admin-api)",
    detail:
      "Server-side sessions, CSRF verification, role permissions, request validation, audit logging and 60-second assertion token minting.",
    accent: "text-zinc-200",
  },
  {
    title: "SocialX platform API (/socialx-api/v1)",
    detail:
      "Independent enforcement layer: verifies the signed assertion, resolves the required permission, applies feature flags, maintenance mode and lockdown.",
    accent: "text-zinc-200",
  },
  {
    title: "SocialX database & object storage",
    detail: "Never reachable from this console. Only the SocialX backend reads and writes platform data.",
    accent: "text-zinc-500",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-black px-6 py-16">
      <div className="mx-auto max-w-5xl space-y-14">
        <header className="space-y-5">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-socialx-red text-sm font-bold text-white">SX</span>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-zinc-500">
              External control plane
            </p>
          </div>
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight text-white">
            SocialX Super Admin Control Center
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-zinc-400">
            A standalone administrative website for the SocialX social platform. It is not part of the SocialX app: it
            controls the platform exclusively through the SocialX API, so every suspension, removal, moderation
            decision, feature switch and announcement is executed by the SocialX backend and reflected in the live
            application.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/admin/dashboard"
              className="rounded-md bg-socialx-red px-5 py-2.5 text-sm font-medium text-white transition hover:bg-socialx-red-dark"
            >
              Open the control center
            </Link>
            <Link
              href="/socialx-api/docs"
              className="rounded-md border border-socialx-border px-5 py-2.5 text-sm text-zinc-300 transition hover:border-socialx-red hover:text-white"
            >
              SocialX API reference
            </Link>
            <a
              href="/socialx-api/v1/openapi.json"
              className="rounded-md border border-socialx-border px-5 py-2.5 text-sm text-zinc-300 transition hover:border-socialx-red hover:text-white"
            >
              OpenAPI specification
            </a>
          </div>
        </header>

        <section className="space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">Architecture</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {LAYERS.map((layer, index) => (
              <div key={layer.title} className="rounded-xl border border-socialx-border bg-socialx-panel p-5">
                <p className="text-[11px] font-mono text-zinc-600">layer {index + 1}</p>
                <p className={`mt-2 text-sm font-semibold ${layer.accent}`}>{layer.title}</p>
                <p className="mt-2 text-xs leading-relaxed text-zinc-500">{layer.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">Managed through the API</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              "Dashboard statistics",
              "Users & suspension",
              "Posts",
              "Photos, videos & shorts",
              "Stories",
              "Comments",
              "Reports",
              "Moderation queue",
              "Verification",
              "Notifications",
              "Storage",
              "Platform settings",
              "Global feature controls",
              "Emergency controls",
              "Audit logs",
            ].map((item) => (
              <div key={item} className="flex items-center gap-3 rounded-lg border border-socialx-border bg-black/40 px-4 py-3">
                <span className="h-1.5 w-1.5 rounded-full bg-socialx-red" />
                <span className="text-sm text-zinc-300">{item}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-socialx-border bg-socialx-panel p-6">
          <h2 className="text-sm font-semibold text-white">Security posture</h2>
          <ul className="mt-4 grid gap-3 text-xs text-zinc-400 md:grid-cols-2">
            {[
              "No SocialX database credentials in the console",
              "No privileged tokens in the browser bundle or localStorage",
              "Server-side admin sessions with idle + absolute expiry",
              "Double-submit CSRF protection on every mutation",
              "Login rate limiting and attempt auditing",
              "Exact-origin CORS for the Admin Console domain",
              "Role permissions enforced twice: console UI and SocialX API",
              "Dual audit trails (console + SocialX backend)",
            ].map((item) => (
              <li key={item} className="flex gap-3">
                <span className="text-emerald-400">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
