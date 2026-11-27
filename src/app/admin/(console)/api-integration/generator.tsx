"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { adminFetch, AdminApiError, formatDate, relativeTime, useResource } from "@/admin/api";
import {
  Badge, Button, Card, EmptyState, ErrorState, Input, Modal, PageHeader, Skeleton, StatCard, useToast,
} from "@/admin/ui";
import { Tooltip } from "@/admin/components/ui-pro";
import {
  IconActivity, IconAlert, IconCheck, IconCode, IconCopy, IconExternal, IconRefresh, IconSearch,
  IconServer, IconShield, IconSpark,
} from "@/admin/components/icons";
import {
  WebsiteSummarySchema, websitePageSchema,
  type Website, type WebsiteSummary,
} from "@/contracts/websites";

export type GeneratorEndpoint = {
  method: string;
  path: string;
  permission: string | null;
  mutating: boolean;
  summary: string;
};

type PermissionGroup = { label: string; hint: string; permissions: string[] };

const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    label: "Accounts & People",
    hint: "Profiles, blocks, bans, verification",
    permissions: [
      "users:read", "users:suspend", "users:unsuspend", "users:verify", "users:message",
      "accounts:read", "accounts:block", "accounts:unblock", "accounts:ban",
      "accounts:restrict_features", "accounts:history:read",
      "verification:read", "verification:decide",
    ],
  },
  {
    label: "Content & Media",
    hint: "Posts, photos, videos, shorts, stories, comments",
    permissions: [
      "content:read", "content:delete", "content:moderate", "content:restore",
      "comments:read", "comments:moderate",
    ],
  },
  {
    label: "Safety & Moderation",
    hint: "Reports, moderation queue, policy violations",
    permissions: [
      "reports:read", "reports:resolve", "moderation:read", "moderation:decide",
      "violations:read", "violations:write", "violations:ban",
    ],
  },
  {
    label: "Chat Control",
    hint: "Conversations, groups, reports, settings, audit",
    permissions: [
      "chat:read", "chat:accounts:read", "chat:accounts:write", "chat:restrict",
      "chat:conversations:read", "chat:groups:read", "chat:groups:write",
      "chat:reports:read", "chat:reports:resolve", "chat:moderate",
      "chat:content:review", "chat:messages:read", "chat:settings:read",
      "chat:settings:write", "chat:audit:read",
    ],
  },
  {
    label: "Infrastructure & Settings",
    hint: "Dashboard stats, storage, feature flags, emergency",
    permissions: [
      "stats:read", "storage:read", "settings:read", "settings:write",
      "features:read", "features:write", "emergency:read", "emergency:execute",
    ],
  },
  {
    label: "Notifications & Audit",
    hint: "Announcements, audit logs",
    permissions: ["notifications:read", "notifications:send", "audit:read"],
  },
];

type Preset = { label: string; hint: string; permissions: string[] | "__all__" };

const PRESETS: Preset[] = [
  {
    label: "Read-only API",
    hint: "Stats, directories, content metadata",
    permissions: [
      "stats:read", "users:read", "content:read", "comments:read", "reports:read",
      "moderation:read", "verification:read", "notifications:read", "storage:read",
      "settings:read", "features:read", "audit:read", "accounts:read",
      "chat:read", "chat:accounts:read", "chat:conversations:read", "chat:groups:read",
      "chat:reports:read", "chat:settings:read",
    ],
  },
  {
    label: "Moderation & Enforcement",
    hint: "Warn, suspend, ban, restrict, audit",
    permissions: [
      "users:read", "content:read", "content:moderate", "content:delete",
      "reports:read", "reports:resolve", "moderation:read", "moderation:decide",
      "violations:read", "violations:write", "violations:ban",
      "accounts:read", "accounts:block", "accounts:unblock", "accounts:ban",
      "accounts:restrict_features", "accounts:history:read",
      "chat:read", "chat:accounts:read", "chat:conversations:read", "chat:groups:read",
      "chat:reports:read", "chat:reports:resolve", "chat:moderate", "chat:content:review",
      "audit:read",
    ],
  },
  {
    label: "Full Web Control",
    hint: "Everything this website may use",
    permissions: "__all__",
  },
];

const FLOW = `Browser / Client Website
   │   (never holds the API key — no secrets in the browser bundle)
   ▼
Website Backend (server-side only)
   │   Reads SOCIALX_API_BASE_URL + SOCIALX_API_KEY from env
   │   Builds Authorization: Bearer <key> on every request
   ▼
SocialX Platform API ── /socialx-api/v1/**
   │   Identifies the website by API key hash
   │   Checks active status + scope · enforces feature flags
   │   Logs every request for audit & monitoring
   ▼
SocialX Database & Storage  (never reachable from the browser)`;

function buildPrompt(opts: {
  websiteName: string;
  allowedOrigin: string;
  apiBaseUrl: string;
  selected: string[];
  endpoints: GeneratorEndpoint[];
}): string {
  const { websiteName, allowedOrigin, apiBaseUrl, selected, endpoints } = opts;
  const name = websiteName.trim() || "Your Website";
  const origin = allowedOrigin.trim() || "https://your-website.example";
  const baseUrl = apiBaseUrl.trim() || "https://api.socialx.example/v1";

  const perms = selected.length ? selected : ["(none selected yet — configure permissions before integrating)"];
  const permissionLines = perms
    .map((p) => {
      if (p.startsWith("(")) return `- ${p}`;
      const [resource, action] = p.split(":");
      return `- \`${p}\` — ${action.replace(/_/g, " ")} · ${resource.replace(/_/g, " ")}`;
    })
    .join("\n");

  const usable = endpoints.filter((e) => e.permission === null || selected.includes(e.permission));
  const endpointLines = usable
    .map((e) => `- \`${e.method.padEnd(7)}\` \`${e.path.padEnd(46)}\` \`${(e.permission ?? "authenticated").padEnd(32)}\`${e.summary}`)
    .join("\n");

  return `# Integrate ${name} with SocialX — two-key API integration\n\nYou are a coding agent integrating **${name}** with the **SocialX** social platform.\nBuild the integration inside the website's own codebase as a **separate application**. Never reuse the SocialX frontend.\n\n---\n\n## 1. Architecture (non-negotiable)\n\n${FLOW}\n\n- All communication happens over HTTPS from the website's own backend.\n- The website never holds or ships the API key to the browser.\n- The website never connects to the SocialX database directly.\n- The website never bypasses SocialX backend security. SocialX is the authoritative enforcer.\n\n## 2. The two keys (the only credentials)\n\n| Key | Purpose | Stored where |\n| --- | --- | --- |\n| **API Base URL** | Where the website sends requests (public, safe to share) | environment: \`SOCIALX_API_BASE_URL\` |\n| **API Key** | Identifies the website and scopes its access (secret, shown once) | environment: \`SOCIALX_API_KEY\` |\n\n\`\`\`bash\nSOCIALX_API_BASE_URL=${baseUrl}\nSOCIALX_API_KEY=<the API key issued by the SocialX Admin Panel — shown once, store it server-side only>\n\`\`\`\n\nThere are **no** Client ID, Client Secret or Application ID. The API Key fully identifies this website; SocialX logs every request, checks its scope on every endpoint, and the Admin Panel can show usage, rotate the key, or revoke it at any moment.\n\nRules:\n- Never paste the key in code, commits, screenshots, chat, or logs.\n- Never send it to a third-party browser bundle.\n- Rotate it immediately if it leaks.\n\n## 3. Authenticating requests\n- Every request: \`Authorization: Bearer <SOCIALX_API_KEY>\`\n- Every request must be sent from the website backend server-side.\n- SocialX identifies the website purely by the key — do not add identity headers or claims.\n\n## 4. Permissions this website may use\n\nOnly the following permission scope may be used. SocialX re-verifies the scope on every endpoint:\n\n${permissionLines}\n\n- Missing permission → HTTP 403 with \`requiredPermission\`. Request more access from the SocialX operator; never circumvent.\n\n## 5. Endpoints available to this website (exact contract)\n\n${usable.length ? endpointLines : "_(no permissions selected — configure the website's permissions in the Admin Panel first)_"}\n\nPagination & search:\n\`?page=1&pageSize=20&q=<search text>\` — every list endpoint accepts the same. Per-category filters are documented per endpoint.\n\nError envelope: \`{ "error": { "code": "...", "message": "...", "requiredPermission": "...", "missing": ["..."] } }\`\nErrors: 400 validation · 401 invalid/stale key · 403 blocked by scope/restriction · 404 missing · 409 conflict · 429 rate limited (per-website, 120/min) · 503 maintenance/lockdown.\n\nRetry rules:\n- GET requests: retry on 408/429/500/502/503 with exponential backoff.\n- Mutations (POST/PATCH/DELETE): never auto-retry — a duplicate could double-apply.\n\n## 6. Safety rails\n\n- Do not rebuild SocialX tables, conversations or message text on the website. Always read live from the API.\n- Reported evidence: blur/placeholder until the authorized review flow is used.\n- End-to-end encrypted conversations cannot be read — no exceptions. Render them as unavailable.\n- Block/ban/suspend actions must be visible and idempotent in the UI: confirm, then show the SocialX outcome (\`effect\`), never a fake success.\n- Never display raw keys or tokens in UI.\n- Logging: show the SocialX outcome (\`targetId\`, \`action\`, \`summary\`) and rely on Admin Panel audit streams.\n\n## 7. Delivery checklist\n\n- [ ] Website backend reads \`SOCIALX_API_BASE_URL\` and \`SOCIALX_API_KEY\` from the environment\n- [ ] Every SocialX call goes through one shared server-side client module\n- [ ] Permission gating mirrors the scope above — visible only what the key allows\n- [ ] Every list call paginates (\`page\`/\`pageSize\`) with the \`q\` search input\n- [ ] Mutations confirm before executing and show the SocialX response\n- [ ] Evidence is blur-first; no E2EE decryption path anywhere\n- [ ] No SocialX credentials in the browser bundle or in logs\n- [ ] The website is registered and holds only the two keys (URL + API Key) issued by the SocialX Admin Panel\n\n---\nGenerated by the SocialX Super Admin Control Center.\nThe SocialX backend remains the authoritative enforcement layer, not this document.`;
}

function GroupSelector({
  group, selected, onToggle, onSelectAll, onClear,
}: {
  group: PermissionGroup;
  selected: Set<string>;
  onToggle: (key: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
}) {
  const selectedCount = group.permissions.filter((p) => selected.has(p)).length;
  return (
    <div className="border border-socialx-border bg-black/30">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-socialx-border px-3.5 py-2">
        <div>
          <p className="text-xs font-semibold text-white">{group.label}</p>
          <p className="text-[10px] text-zinc-500">{group.hint}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] tabular-nums text-zinc-500">{selectedCount}/{group.permissions.length}</span>
          <button onClick={onSelectAll} className="text-[10px] font-semibold text-socialx-red hover:underline">all</button>
          <button onClick={onClear} className="text-[10px] text-zinc-500 hover:text-zinc-300">none</button>
        </div>
      </div>
      <div className="max-h-40 overflow-y-auto p-1.5">
        {group.permissions.map((permission) => (
          <label key={permission} className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.03]">
            <input type="checkbox" checked={selected.has(permission)} onChange={() => onToggle(permission)} className="h-3.5 w-3.5 shrink-0" />
            <span className="font-mono text-[11px]">{permission}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

type RevealState = { website: Website; oneTimeKey: string } | null;

function WebsiteRevealModal({ reveal, baseUrl, onClose }: { reveal: NonNullable<RevealState>; baseUrl: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const website = reveal.website;
  const oneTimeKey = reveal.oneTimeKey;

  async function copyKey() {
    try { await navigator.clipboard.writeText(oneTimeKey); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* unavailable */ }
  }
  async function copyUrl() {
    try { await navigator.clipboard.writeText(baseUrl); setCopiedUrl(true); setTimeout(() => setCopiedUrl(false), 1600); } catch { /* unavailable */ }
  }
  function downloadKeyFile() {
    const content = `# ${website.name} — SocialX API keys (two-key integration)\n# Issued ${new Date().toUTCString()}\n\nSOCIALX_API_BASE_URL=${baseUrl}\nSOCIALX_API_KEY=${oneTimeKey}\n\n# Keep this file server-side only. Never commit it, never paste it in frontend code.\n# The API Key identifies this website to SocialX — rotate it immediately if it leaks.\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${website.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "website"}-socialx-keys.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 1600);
  }

  return (
    <Modal open title={`API Key created — ${website.name}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-start gap-2 border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200">
          <IconAlert size={14} className="mt-0.5 shrink-0" />
          <span>This is the <strong>only</strong> time the plaintext API Key is shown. SocialX stores only a hash — after you close this window it can never be recovered. If it leaks, rotate the key immediately.</span>
        </div>
        <div className="space-y-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Key #1 · API Base URL (public)</p>
            <div className="mt-1.5 flex">
              <code className="min-w-0 flex-1 break-all border border-socialx-border bg-black px-3 py-2 font-mono text-[11px] text-emerald-300">{baseUrl}</code>
              <button onClick={() => void copyUrl()} className="border border-socialx-border border-l-0 bg-socialx-surface px-3 text-zinc-400 hover:text-white" title="Copy base URL">
                {copiedUrl ? <IconCheck size={14} className="text-emerald-300" /> : <IconCopy size={14} />}
              </button>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Key #2 · API Key (secret — shown once)</p>
            <div className="mt-1.5 flex">
              <code className="min-w-0 flex-1 break-all border border-socialx-border bg-black px-3 py-2 font-mono text-[11px] text-socialx-red">{oneTimeKey}</code>
              <button onClick={() => void copyKey()} className="border border-socialx-border border-l-0 bg-socialx-surface px-3 text-zinc-400 hover:text-white" title="Copy API key">
                {copied ? <IconCheck size={14} className="text-emerald-300" /> : <IconCopy size={14} />}
              </button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => void copyKey()}>
            <IconCopy size={13} /> {copied ? "Copied ✓" : "Copy API Key"}
          </Button>
          <Button variant="subtle" size="sm" onClick={downloadKeyFile}>
            <IconExternal size={13} /> {downloaded ? "Downloaded ✓" : "Download keys file"}
          </Button>
          <Button variant="default" size="sm" onClick={onClose}>Close</Button>
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-500">
          Store both values server-side as <span className="font-mono text-zinc-300">SOCIALX_API_BASE_URL</span> and <span className="font-mono text-zinc-300">SOCIALX_API_KEY</span>. Never put the API Key in frontend code, commits, or logs.
        </p>
      </div>
    </Modal>
  );
}

export default function ApiIntegrationGenerator({
  endpoints,
  defaultBaseUrl,
  permissions,
}: {
  endpoints: GeneratorEndpoint[];
  defaultBaseUrl: string;
  permissions: string[];
}) {
  const toast = useToast();

  // Local create form state
  const [name, setName] = useState("My SocialX Store");
  const [origin, setOrigin] = useState("https://my-store.example");
  const [selected, setSelected] = useState<Set<string>>(() => {
    const preset = PRESETS[0].permissions;
    return new Set(preset === "__all__" ? permissions : preset);
  });
  const [permissionSearch, setPermissionSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [baseUrlOverride, setBaseUrlOverride] = useState("");
  const baseUrl = baseUrlOverride.trim() || defaultBaseUrl;

  // Managed website list (server-backed)
  const websites = useResource<{ data: Website[] }>({
    path: "/admin-api/socialx/websites?pageSize=50",
    schema: websitePageSchema,
  });
  const summary = useResource<WebsiteSummary>({
    path: "/admin-api/socialx/websites/summary",
    schema: WebsiteSummarySchema,
  });

  const [selectedWebsiteId, setSelectedWebsiteId] = useState<string | null>(null);
  const [reveal, setReveal] = useState<RevealState>(null);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const websiteList = websites.data?.data ?? [];
  const selectedWebsite = websiteList.find((w) => w.id === selectedWebsiteId) ?? null;

  // A website is "connected" the moment SocialX has recorded a real API call
  // from its key. Once that happens every demo/sample placeholder on this page
  // is retired automatically and only live API figures remain.
  const connectedWebsites = websiteList.filter((w) => w.status === "active" && Boolean(w.lastUsedAt));
  const liveConnection = connectedWebsites.length > 0;
  const [demoOverride, setDemoOverride] = useState(false);
  const demoMode = !liveConnection && !demoOverride;

  useEffect(() => {
    if (!liveConnection) return;
    try {
      window.localStorage.setItem("sx_api_demo_mode_dismissed", "1");
    } catch { /* storage unavailable */ }
  }, [liveConnection]);

  const prompt = useMemo(
    () => buildPrompt({
      websiteName: selectedWebsite ? selectedWebsite.name : name,
      allowedOrigin: selectedWebsite ? selectedWebsite.origin : origin,
      apiBaseUrl: baseUrl,
      selected: selectedWebsite ? selectedWebsite.permissions : [...selected],
      endpoints,
    }),
    [selectedWebsite, name, origin, baseUrl, selected, endpoints],
  );

  const filteredGroups = useMemo(() => {
    const q = permissionSearch.trim().toLowerCase();
    return PERMISSION_GROUPS.map((group) => ({
      ...group,
      permissions: group.permissions.filter((p) => !q || p.toLowerCase().includes(q)),
    })).filter((g) => g.permissions.length > 0);
  }, [permissionSearch]);

  const previewRef = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  function togglePermission(permission: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      return next;
    });
  }

  function applyPreset(preset: Preset) {
    if (preset.permissions === "__all__") setSelected(new Set(permissions));
    else setSelected(new Set(preset.permissions.filter((p) => permissions.includes(p))));
  }

  async function copyBaseUrl() {
    try {
      await navigator.clipboard.writeText(baseUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1400);
    } catch { /* unavailable */ }
  }

  async function createWebsite() {
    if (creating) return;
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      toast.push({ tone: "error", title: "Website name required", description: "Use at least 2 characters." });
      return;
    }
    if (selected.size === 0) {
      toast.push({ tone: "error", title: "Select permissions", description: "Select at least one API permission for this website." });
      return;
    }
    setCreating(true);
    try {
      const result = await adminFetch<{
        targetId: string; summary?: string; oneTimeKey: string; apiKeyPrefix: string;
      }>("/admin-api/socialx/websites", {
        method: "POST",
        body: { name: cleanName, origin: origin.trim(), permissions: [...selected] },
      });
      setReveal({
        website: {
          id: result.targetId,
          name: name.trim(),
          origin: origin.trim(),
          apiKeyPrefix: result.apiKeyPrefix ?? `sxk_${"…".repeat(12)}`,
          status: "active",
          permissions: [...selected],
          permissionsCount: selected.size,
          createdBy: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          lastUsedAt: null,
          requestCount: 0,
        },
        oneTimeKey: result.oneTimeKey,
      });
      setSelectedWebsiteId(result.targetId);
      toast.push({ tone: "success", title: "Website API key created", description: `"${name.trim()}" can now connect with the two keys.` });
      void websites.refresh();
      void summary.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Key creation failed", description: err instanceof AdminApiError ? err.message : "Request failed" });
    } finally {
      setCreating(false);
    }
  }

  async function rotateKey(website: Website) {
    if (rotatingId) return;
    setRotatingId(website.id);
    try {
      const result = await adminFetch<{ oneTimeKey: string }>("/admin-api/socialx/websites/" + website.id + "/rotate-key", { method: "POST" });
      setReveal({ website, oneTimeKey: result.oneTimeKey });
      toast.push({ tone: "success", title: "API key rotated", description: "The old key stopped working immediately." });
      void websites.refresh();
      void summary.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Rotation failed", description: err instanceof AdminApiError ? err.message : "Request failed" });
    } finally {
      setRotatingId(null);
    }
  }

  async function setStatus(website: Website, status: "active" | "revoked") {
    try {
      const endpoint = status === "revoked" ? "revoke" : "activate";
      await adminFetch("/admin-api/socialx/websites/" + website.id + "/" + endpoint, { method: "POST" });
      toast.push({ tone: "success", title: status === "revoked" ? "Website revoked" : "Website reactivated", description: `"${website.name}" is now ${status}.` });
      void websites.refresh();
      void summary.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Action failed", description: err instanceof AdminApiError ? err.message : "Request failed" });
    }
  }

  async function copyPrompt() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(prompt);
      ok = true;
    } catch {
      const textArea = previewRef.current;
      if (textArea) {
        textArea.focus();
        textArea.select();
        ok = document.execCommand("copy");
      }
    }
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1800); }
  }

  function selectAll() {
    const textArea = previewRef.current;
    if (!textArea) return;
    textArea.focus();
    textArea.select();
    textArea.setSelectionRange(0, textArea.value.length);
  }

  function downloadPrompt() {
    const blob = new Blob([prompt], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "socialx-api-integration-prompt.md";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 1800);
  }

  const s = summary.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Integration Generator"
        description="Create and manage the two keys every website uses to connect with SocialX: the public API Base URL and a secret API Key issued once. The prompt below carries the exact two-key integration recipe — paste it into any website's AI Builder or Coding AI."
        actions={
          <div className="flex items-center gap-2">
            <Badge tone="success">{s?.active ?? 0} active</Badge>
            <Badge tone="neutral">{s?.total ?? 0} websites</Badge>
            <Badge tone="info">{(s?.totalRequests ?? 0).toLocaleString()} requests</Badge>
          </div>
        }
      />

      {summary.error || websites.error ? (
        <div className="space-y-3">
          {summary.error ? <ErrorState error={summary.error} onRetry={() => summary.refresh()} /> : null}
          {websites.error ? <ErrorState error={websites.error} onRetry={() => websites.refresh()} /> : null}
        </div>
      ) : null}

      {/* Demo-data lifecycle notice */}
      {liveConnection ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-emerald-500/40 bg-emerald-500/[0.07] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <IconCheck size={15} className="mt-0.5 shrink-0 text-emerald-300" />
            <div>
              <p className="text-xs font-semibold text-emerald-200">
                API connected — demo data removed automatically
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-200/70">
                {connectedWebsites.length} website{connectedWebsites.length === 1 ? "" : "s"} ha{connectedWebsites.length === 1 ? "s" : "ve"} made real API calls, so all sample placeholders are switched off. Every figure below is live from SocialX.
              </p>
            </div>
          </div>
          <Link
            href="/admin/api-integration/connection"
            className="inline-flex items-center gap-1.5 border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
          >
            <IconActivity size={13} /> View connection status
          </Link>
        </div>
      ) : demoMode ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-500/40 bg-amber-500/[0.07] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <IconAlert size={15} className="mt-0.5 shrink-0 text-amber-300" />
            <div>
              <p className="text-xs font-semibold text-amber-200">Demo mode — no live API connection yet</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-amber-200/70">
                Sample values are shown until a website calls the API with its key. The moment a real request arrives, demo data is removed automatically.
              </p>
            </div>
          </div>
          <Button size="sm" variant="subtle" onClick={() => setDemoOverride(true)}>Hide demo notice</Button>
        </div>
      ) : null}

      {/* Stats strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Website keys" value={s?.total ?? 0} hint={`${s?.active ?? 0} active · ${s?.revoked ?? 0} revoked`} loading={summary.loading} icon={<IconServer size={16} />} />
        <StatCard label="Total requests" value={s?.totalRequests ?? 0} hint={liveConnection ? `${s?.requestsLast24h ?? 0} in the last 24h · live` : `${s?.requestsLast24h ?? 0} in the last 24h${demoMode ? " · demo" : ""}`} loading={summary.loading} icon={<IconRefresh size={16} />} />
        <StatCard label="API base URL" value={renderShortUrl(baseUrl)} hint="public — safe to share" loading={false} icon={<IconCode size={16} />} />
        <StatCard label="Website key" value={selectedWebsite ? selectedWebsite.apiKeyPrefix : "not created yet"} hint={selectedWebsite ? `${selectedWebsite.permissionsCount} permissions` : "create one on the left"} loading={false} icon={<IconShield size={16} />} />
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        {/* ===== LEFT COLUMN ===== */}
        <div className="space-y-4 xl:col-span-5">
          {/* Create form */}
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Create website API key</h2>
                <p className="mt-0.5 text-xs text-zinc-500">One website → one API key. The plaintext key is shown once.</p>
              </div>
              <IconShield size={16} className="shrink-0 text-socialx-red" />
            </div>

            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Website name</span>
                <Input value={name} onChange={setName} placeholder="e.g. My SocialX Store" className="mt-1.5" />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Allowed origin (website domain)</span>
                <Input value={origin} onChange={setOrigin} placeholder="https://your-website.example" className="mt-1.5" />
              </label>

              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Permission presets</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="border border-socialx-border bg-black/40 px-2.5 py-1.5 text-left transition hover:border-socialx-red"
                    >
                      <span className="block text-[11px] font-medium text-white">{preset.label}</span>
                      <span className="mt-0.5 block text-[10px] text-zinc-500">{preset.hint}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSelected(new Set())}
                    className="border border-socialx-border bg-black/40 px-2.5 py-2 text-[11px] text-zinc-400 transition hover:border-zinc-600 hover:text-white"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 border border-socialx-border bg-black px-3 py-2 focus-within:border-socialx-red">
                  <IconSearch size={13} className="text-zinc-600" />
                  <input
                    value={permissionSearch}
                    onChange={(e) => setPermissionSearch(e.target.value)}
                    placeholder="Filter permissions…"
                    className="w-full bg-transparent text-xs text-white placeholder:text-zinc-600 focus:outline-none"
                  />
                </div>
                <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Permissions ({selected.size})</p>
                <div className="mt-1.5 space-y-2">
                  {filteredGroups.map((group) => (
                    <GroupSelector
                      key={group.label}
                      group={group}
                      selected={selected}
                      onToggle={togglePermission}
                      onSelectAll={() => setSelected((current) => new Set([...current, ...group.permissions]))}
                      onClear={() => setSelected((current) => { const next = new Set(current); group.permissions.forEach((p) => next.delete(p)); return next; })}
                    />
                  ))}
                </div>
              </div>

              <Button variant="primary" className="w-full" disabled={creating || selected.size === 0} onClick={() => void createWebsite()}>
                {creating ? "Creating key…" : "Create Website API Key"}
              </Button>
              <p className="text-[11px] leading-relaxed text-zinc-600">
                Creates a website with the selected permissions and returns its two keys — the public API Base URL and a secret API Key shown exactly once.
              </p>
            </div>
          </Card>

          {/* Managed websites */}
          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">Managed websites</h2>
              <Badge tone="neutral">{websiteList.length}</Badge>
            </div>
            <div className="mt-3 space-y-2">
              {websites.loading ? (
                Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)
              ) : websiteList.length === 0 ? (
                <EmptyState title="No websites yet" message="Create your first website above — SocialX issues the two keys." />
              ) : (
                websiteList.map((website) => (
                  <div key={website.id} className="border border-socialx-border bg-black/40 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <button onClick={() => setSelectedWebsiteId(website.id)} className="min-w-0 text-left">
                        <p className="truncate font-medium text-white">{website.name}</p>
                        <p className="truncate font-mono text-[10px] text-zinc-500">{website.apiKeyPrefix}</p>
                      </button>
                      <Badge tone={website.status === "active" ? "success" : "danger"}>{website.status}</Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span className="max-w-[220px] truncate" title={website.origin}>{website.origin || "no origin"}</span>
                      <span>{website.permissionsCount} perms</span>
                      <span>{website.requestCount} req</span>
                      <span>{website.lastUsedAt ? relativeTime(website.lastUsedAt) : "never used"}</span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <Button size="sm" variant="subtle" onClick={() => setSelectedWebsiteId(website.id)}>Select</Button>
                      <Button size="sm" variant="subtle" disabled={rotatingId === website.id} onClick={() => void rotateKey(website)}>
                        {rotatingId === website.id ? "Rotating…" : "Rotate key"}
                      </Button>
                      {website.status === "active" ? (
                        <Button size="sm" variant="danger" onClick={() => void setStatus(website, "revoked")}>Revoke</Button>
                      ) : (
                        <Button size="sm" variant="subtle" onClick={() => void setStatus(website, "active")}>Reactivate</Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

        {/* ===== RIGHT COLUMN: two keys + prompt ===== */}
        <div className="xl:col-span-7">
          <div className="space-y-4 xl:sticky xl:top-5">
            {/* Two keys panel */}
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Two keys · website integration</h2>
                <Badge tone="info">public + secret</Badge>
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">Exactly two credentials are issued to any website. No Client ID, Client Secret, Application ID, or other keys are needed.</p>
              <div className="mt-3 space-y-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Key #1 · API Base URL</p>
                  <div className="mt-1.5 flex">
                    <input
                      value={baseUrl}
                      onChange={(e) => setBaseUrlOverride(e.target.value)}
                      aria-label="SocialX API Base URL"
                      className="min-w-0 flex-1 border border-socialx-border bg-black px-3 py-2 font-mono text-xs text-emerald-300 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void copyBaseUrl()}
                      className="border border-socialx-border border-l-0 bg-socialx-surface px-3 text-zinc-400 hover:text-white"
                      title="Copy Base URL"
                    >
                      {copiedUrl ? <IconCheck size={13} className="text-emerald-300" /> : <IconCopy size={13} />}
                    </button>
                  </div>
                </div>
                <div className="border border-socialx-border bg-black/40 p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Key #2 · API Key</p>
                  {selectedWebsite ? (
                    <>
                      <p className="mt-1.5 font-mono text-sm text-white">{selectedWebsite.apiKeyPrefix}</p>
                      <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
                        The plaintext key is shown once — when the website was created or rotated. To get a new key, select that website on the left and press <span className="font-semibold text-zinc-300">Rotate key</span>. Status: <span className="text-zinc-300">{selectedWebsite.status}</span> · {selectedWebsite.permissionsCount} permissions · {selectedWebsite.requestCount} requests.
                      </p>
                      <p className="mt-2 text-[10px] text-zinc-600">
                        Last used: {selectedWebsite.lastUsedAt ? formatDate(selectedWebsite.lastUsedAt) : "never"} · Created {selectedWebsite.createdAt ? formatDate(selectedWebsite.createdAt) : "—"}
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
                      Select an existing website or create one — the two keys appear together. The API Key is never shown after creation; the prefix above is just a stable identifier.
                    </p>
                  )}
                </div>
              </div>
            </Card>

            {/* Prompt preview */}
            <Card className="flex flex-col">
              <div className="border-b border-socialx-border px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <IconSpark size={14} className="text-socialx-red" /> Generated prompt
                  </h2>
                  <Tooltip label="Estimated tokens">
                    <span className="border border-socialx-border bg-black/40 px-2 py-1 font-mono text-[10px] text-zinc-400">
                      ~{Math.ceil(prompt.length / 4).toLocaleString()} tokens
                    </span>
                  </Tooltip>
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Paste this into any website&rsquo;s AI Builder or Coding AI — it generates the backend integration using only these two keys.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="primary" onClick={() => void copyPrompt()}>
                    {copied ? <IconCheck size={14} /> : <IconCode size={14} />} {copied ? "Copied!" : "Copy Prompt"}
                  </Button>
                  <Button size="sm" variant="subtle" onClick={selectAll}>
                    <IconCheck size={14} /> Select All
                  </Button>
                  <Button size="sm" variant="subtle" onClick={downloadPrompt}>
                    {downloaded ? <IconCheck size={14} /> : <IconExternal size={14} />} {downloaded ? "Downloaded!" : "Download Prompt"}
                  </Button>
                </div>
              </div>
              <textarea
                ref={previewRef}
                value={prompt}
                readOnly
                spellCheck={false}
                onFocus={selectAll}
                aria-label="Generated SocialX API integration prompt"
                className="h-[540px] w-full resize-none bg-black px-5 py-4 font-mono text-[11px] leading-relaxed text-zinc-300 placeholder:text-zinc-600 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-socialx-border px-5 py-3">
                <p className="text-[11px] text-zinc-600">
                  The prompt references env vars (<span className="font-mono">SOCIALX_API_BASE_URL</span> · <span className="font-mono">SOCIALX_API_KEY</span>) — it never embeds credentials.
                </p>
                <span className="text-[10px] text-zinc-600">{prompt.length.toLocaleString()} chars · {prompt.split("\n").length.toLocaleString()} lines</span>
              </div>
            </Card>
          </div>
        </div>
      </div>

      {/* One-time key reveal modals */}
      {reveal ? <WebsiteRevealModal reveal={reveal} baseUrl={baseUrl} onClose={() => setReveal(null)} /> : null}
    </div>
  );
}

function renderShortUrl(url: string): string {
  if (url.length <= 52) return url;
  return "…" + url.slice(-48);
}
