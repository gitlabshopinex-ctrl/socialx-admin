"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { adminFetch, AdminApiError, formatDate, relativeTime, useResource } from "@/admin/api";
import {
  Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Skeleton, StatCard, useToast,
} from "@/admin/ui";
import { Progress, Tabs, Tooltip } from "@/admin/components/ui-pro";
import {
  IconAlert, IconCheck, IconCode, IconExternal, IconLock, IconRefresh, IconSearch,
  IconServer, IconShield, IconSpark,
} from "@/admin/components/icons";
import {
  ConnectionStatusSchema, websitePageSchema,
  type ConnectionProbeResult, type ConnectionStatus, type Website,
} from "@/contracts/websites";

const DEMO_STORAGE_KEY = "sx_api_demo_mode_dismissed";

/* localStorage-backed external store so the demo flag never needs
 * setState-in-effect and stays stable across hydration. */
const demoListeners = new Set<() => void>();
function subscribeDemo(cb: () => void) {
  demoListeners.add(cb);
  return () => { demoListeners.delete(cb); };
}
function readDemoDismissed(): boolean {
  try {
    return window.localStorage.getItem(DEMO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}
function demoServerSnapshot(): boolean {
  return false;
}
function writeDemoDismissed(next: boolean) {
  try {
    if (next) window.localStorage.setItem(DEMO_STORAGE_KEY, "1");
    else window.localStorage.removeItem(DEMO_STORAGE_KEY);
  } catch { /* storage unavailable */ }
  demoListeners.forEach((l) => l());
}

type EndpointTab = "working" | "not_working" | "not_permitted";

function statusTone(status: ConnectionProbeResult["status"]) {
  if (status === "working") return "success" as const;
  if (status === "not_permitted") return "warning" as const;
  return "danger" as const;
}

function statusLabel(status: ConnectionProbeResult["status"]) {
  if (status === "working") return "Working";
  if (status === "not_permitted") return "No permission";
  return "Not working";
}

function EndpointRow({ endpoint }: { endpoint: ConnectionProbeResult }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="border border-socialx-border bg-black px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-400">
            {endpoint.method}
          </span>
          <code className="break-all font-mono text-[11px] text-zinc-200">/{endpoint.path}</code>
          <Badge tone={statusTone(endpoint.status)}>{statusLabel(endpoint.status)}</Badge>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">{endpoint.summary}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-zinc-600">
          {endpoint.permission ? (
            <span className="font-mono">{endpoint.permission}</span>
          ) : (
            <span className="font-mono">authenticated</span>
          )}
          {endpoint.status !== "not_permitted" ? (
            <>
              <span>·</span>
              <span>HTTP {endpoint.httpStatus}</span>
              <span>·</span>
              <span>{endpoint.latencyMs} ms</span>
            </>
          ) : null}
          {endpoint.errorCode ? (
            <>
              <span>·</span>
              <span className="text-socialx-red">{endpoint.errorCode}</span>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function ConnectionMonitor({
  defaultBaseUrl,
  totalPermissions,
}: {
  defaultBaseUrl: string;
  totalPermissions: number;
}) {
  const toast = useToast();

  const websites = useResource<{ data: Website[] }>({
    path: "/admin-api/socialx/websites?pageSize=50",
    schema: websitePageSchema,
  });
  const websiteList = websites.data?.data ?? [];
  const activeList = websiteList.filter((w) => w.status === "active");

  const [explicitId, setExplicitId] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [probing, setProbing] = useState(false);
  const [probeError, setProbeError] = useState<AdminApiError | null>(null);
  const [endpointTab, setEndpointTab] = useState<EndpointTab>("not_working");
  const [search, setSearch] = useState("");

  // Demo-data suppression: once a website is genuinely connected (has real
  // traffic), demo placeholders are retired for this browser.
  const demoDismissed = useSyncExternalStore(subscribeDemo, readDemoDismissed, demoServerSnapshot);

  // Derived selection — no effect needed.
  const selectedId = explicitId ?? activeList[0]?.id ?? null;
  const selectedWebsite = websiteList.find((w) => w.id === selectedId) ?? null;

  const runProbe = useCallback(async (websiteId: string) => {
    setProbing(true);
    setProbeError(null);
    try {
      const result = await adminFetch<ConnectionStatus>(`/admin-api/socialx/websites/${websiteId}/connection`);
      const parsed = ConnectionStatusSchema.safeParse(result);
      if (!parsed.success) {
        throw new AdminApiError(502, "invalid_response", "SocialX returned an unexpected connection payload");
      }
      const data = parsed.data as ConnectionStatus;
      setStatus(data);
      if (data.connection.connected) writeDemoDismissed(true);
      if (data.endpoints.totals.notWorking > 0) setEndpointTab("not_working");
      else if (data.endpoints.totals.notPermitted > 0) setEndpointTab("not_permitted");
      else setEndpointTab("working");
    } catch (err) {
      setProbeError(err instanceof AdminApiError ? err : new AdminApiError(500, "unknown", "Probe failed"));
      setStatus(null);
    } finally {
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    void Promise.resolve().then(() => runProbe(selectedId));
  }, [selectedId, runProbe]);

  const filteredEndpoints = useMemo(() => {
    if (!status) return [];
    const list = status.endpoints[endpointTab === "not_working" ? "notWorking" : endpointTab === "not_permitted" ? "notPermitted" : "working"];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.path.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        (e.permission ?? "").toLowerCase().includes(q),
    );
  }, [status, endpointTab, search]);

  const timelineMax = useMemo(() => {
    if (!status || status.requestTimeline.length === 0) return 1;
    return Math.max(1, ...status.requestTimeline.map((d) => d.success + d.failure));
  }, [status]);

  function clearDemoFlag() {
    writeDemoDismissed(false);
    toast.push({ tone: "info", title: "Demo placeholders restored", description: "Sample data will show again until a website connects." });
  }

  const conn = status?.connection;
  const perms = status?.permissions;
  const endpoints = status?.endpoints;

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Connection Status"
        description="Live view of which websites are connected to SocialX, which permissions they still lack, and which endpoints are currently not working. Every number here comes from a real probe against the running SocialX API."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {conn ? (
              <Badge tone={conn.status === "connected" ? "success" : conn.status === "revoked" ? "danger" : "neutral"}>
                {conn.status === "connected" ? "Connected" : conn.status === "revoked" ? "Revoked" : "Idle — never called"}
              </Badge>
            ) : null}
            <Button
              size="sm"
              variant="primary"
              disabled={!selectedId || probing}
              onClick={() => selectedId && void runProbe(selectedId)}
            >
              <IconRefresh size={13} /> {probing ? "Probing…" : "Re-probe"}
            </Button>
          </div>
        }
      />

      {/* Demo-data notice */}
      {demoDismissed ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-emerald-500/40 bg-emerald-500/[0.07] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <IconCheck size={15} className="mt-0.5 shrink-0 text-emerald-300" />
            <div>
              <p className="text-xs font-semibold text-emerald-200">Demo data retired — live API data only</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-200/70">
                A website has connected with a real API key, so all sample/demo placeholders are switched off. Every figure on this page is read from SocialX.
              </p>
            </div>
          </div>
          <Button size="sm" variant="subtle" onClick={clearDemoFlag}>Restore demo mode</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-500/40 bg-amber-500/[0.07] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <IconAlert size={15} className="mt-0.5 shrink-0 text-amber-300" />
            <div>
              <p className="text-xs font-semibold text-amber-200">No live connection yet — demo placeholders active</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-amber-200/70">
                As soon as any website makes a real API call with its key, demo data is switched off automatically and this page shows live figures only.
              </p>
            </div>
          </div>
        </div>
      )}

      {websites.error ? <ErrorState error={websites.error} onRetry={() => websites.refresh()} /> : null}
      {probeError ? <ErrorState error={probeError} onRetry={() => selectedId && void runProbe(selectedId)} /> : null}

      {/* Website selector */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Connected websites</h2>
            <p className="mt-0.5 text-xs text-zinc-500">Select a website to probe its live connection, permission gaps and endpoint health.</p>
          </div>
          <Badge tone="neutral">{activeList.length} active · {websiteList.length - activeList.length} revoked</Badge>
        </div>
        <div className="mt-3 space-y-2">
          {websites.loading ? (
            Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)
          ) : websiteList.length === 0 ? (
            <EmptyState
              title="No websites registered"
              message="Create a website API key in the API Integration Generator, then return here to watch its connection come alive."
            />
          ) : (
            websiteList.map((website) => {
              const active = website.id === selectedId;
              return (
                <button
                  key={website.id}
                  onClick={() => setExplicitId(website.id)}
                  className={`flex w-full flex-wrap items-center justify-between gap-3 border px-4 py-3 text-left transition ${
                    active
                      ? "border-socialx-red bg-socialx-red/[0.07]"
                      : "border-socialx-border bg-black/40 hover:border-zinc-600"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{website.name}</p>
                    <p className="truncate font-mono text-[10px] text-zinc-500">{website.apiKeyPrefix} · {website.origin || "no origin"}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                    <span>{website.permissionsCount} perms</span>
                    <span>·</span>
                    <span>{website.requestCount} requests</span>
                    <span>·</span>
                    <span>{website.lastUsedAt ? relativeTime(website.lastUsedAt) : "never used"}</span>
                    <Badge tone={website.status === "active" ? "success" : "danger"}>{website.status}</Badge>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </Card>

      {probing && !status ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
        </div>
      ) : null}

      {status ? (
        <>
          {/* Connection KPI strip */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Connection"
              value={conn?.status === "connected" ? "Connected" : conn?.status === "revoked" ? "Revoked" : "Idle"}
              tone={conn?.status === "connected" ? "success" : conn?.status === "revoked" ? "danger" : "warning"}
              hint={conn?.lastUsedAt ? `last call ${relativeTime(conn.lastUsedAt)}` : "no API call received yet"}
              icon={<IconServer size={16} />}
            />
            <StatCard
              label="Permission coverage"
              value={`${perms?.coveragePercent ?? 0}%`}
              tone={(perms?.coveragePercent ?? 0) >= 70 ? "success" : (perms?.coveragePercent ?? 0) >= 35 ? "warning" : "danger"}
              hint={`${perms?.grantedCount ?? 0} granted · ${perms?.notGrantedCount ?? 0} missing`}
              icon={<IconShield size={16} />}
            />
            <StatCard
              label="Endpoints working"
              value={`${endpoints?.totals.working ?? 0}/${endpoints?.totals.total ?? 0}`}
              tone={(endpoints?.totals.notWorking ?? 0) > 0 ? "warning" : "success"}
              hint={`${endpoints?.totals.notWorking ?? 0} failing · ${endpoints?.totals.notPermitted ?? 0} blocked`}
              icon={<IconCode size={16} />}
            />
            <StatCard
              label="Failure rate"
              value={`${conn?.failureRate ?? 0}%`}
              tone={(conn?.failureRate ?? 0) > 10 ? "danger" : (conn?.failureRate ?? 0) > 0 ? "warning" : "success"}
              hint={`${conn?.failedRequests ?? 0} of ${conn?.totalRequests ?? 0} requests · avg ${conn?.avgLatencyMs ?? 0} ms`}
              icon={<IconAlert size={16} />}
            />
          </div>

          {/* Coverage bar */}
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Permission coverage</h2>
              <span className="font-mono text-[11px] text-zinc-500">
                {perms?.grantedCount ?? 0} / {perms?.totalAvailable ?? totalPermissions}
              </span>
            </div>
            <div className="mt-3">
              <Progress
                value={perms?.coveragePercent ?? 0}
                tone={(perms?.coveragePercent ?? 0) >= 70 ? "success" : (perms?.coveragePercent ?? 0) >= 35 ? "warning" : "accent"}
              />
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  Granted ({perms?.grantedCount ?? 0})
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(perms?.granted ?? []).map((p) => (
                    <span key={p} className="border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-200">
                      {p}
                    </span>
                  ))}
                  {(perms?.grantedCount ?? 0) === 0 ? <span className="text-[11px] text-zinc-600">none</span> : null}
                </div>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Not granted yet ({perms?.notGrantedCount ?? 0})
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(perms?.notGranted ?? []).map((p) => (
                    <Tooltip key={p} label="This website cannot use this permission — SocialX returns 403">
                      <span className="border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                        {p}
                      </span>
                    </Tooltip>
                  ))}
                  {(perms?.notGrantedCount ?? 0) === 0 ? (
                    <span className="text-[11px] text-emerald-300">full coverage — nothing missing</span>
                  ) : null}
                </div>
              </div>
            </div>
          </Card>

          {/* Endpoint health */}
          <Card>
            <div className="border-b border-socialx-border px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Endpoint health — live probe</h2>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Every read-only endpoint was called through the real SocialX router at {formatDate(status.probedAt)}. Mutating endpoints are never auto-probed to avoid unintended writes.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="success">{endpoints?.totals.working ?? 0} working</Badge>
                  <Badge tone="danger">{endpoints?.totals.notWorking ?? 0} failing</Badge>
                  <Badge tone="warning">{endpoints?.totals.notPermitted ?? 0} blocked</Badge>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Tabs
                  value={endpointTab}
                  onChange={setEndpointTab}
                  tabs={[
                    { value: "not_working", label: "Not working", count: endpoints?.totals.notWorking },
                    { value: "not_permitted", label: "No permission", count: endpoints?.totals.notPermitted },
                    { value: "working", label: "Working", count: endpoints?.totals.working },
                  ]}
                />
                <div className="flex min-w-[200px] flex-1 items-center gap-2 border border-socialx-border bg-black px-3 py-1.5 focus-within:border-socialx-red">
                  <IconSearch size={13} className="text-zinc-600" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter endpoints…"
                    className="w-full bg-transparent text-xs text-white placeholder:text-zinc-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>
            <div className="max-h-[420px] divide-y divide-socialx-border overflow-y-auto">
              {filteredEndpoints.length === 0 ? (
                <EmptyState
                  title={endpointTab === "not_working" ? "Nothing failing" : endpointTab === "not_permitted" ? "No blocked endpoints" : "No endpoints match"}
                  message={
                    endpointTab === "not_working"
                      ? "Every permitted read-only endpoint responded successfully."
                      : endpointTab === "not_permitted"
                        ? "This website holds permission for every probed endpoint."
                        : "Adjust the filter to see endpoints."
                  }
                />
              ) : (
                filteredEndpoints.map((endpoint) => <EndpointRow key={`${endpoint.method}:${endpoint.path}`} endpoint={endpoint} />)
              )}
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Recent failures */}
            <Card>
              <div className="border-b border-socialx-border px-5 py-3.5">
                <h2 className="text-sm font-semibold text-white">Recent failed calls</h2>
                <p className="mt-0.5 text-[11px] text-zinc-500">Actual rejected requests recorded by SocialX for this website.</p>
              </div>
              {status.recentFailures.length === 0 ? (
                <EmptyState title="No failures recorded" message="This website has not had a rejected API call." />
              ) : (
                <div className="max-h-72 divide-y divide-socialx-border overflow-y-auto">
                  {status.recentFailures.map((f) => (
                    <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                      <div className="min-w-0">
                        <code className="break-all font-mono text-[11px] text-zinc-300">{f.method} {f.path.replace("/socialx-api/v1", "")}</code>
                        <p className="mt-0.5 text-[10px] text-zinc-600">
                          {f.permission ? <span className="font-mono">{f.permission}</span> : "unauthenticated"} · {relativeTime(f.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone="danger">{f.httpStatus}</Badge>
                        {f.errorCode ? <span className="font-mono text-[10px] text-socialx-red">{f.errorCode}</span> : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Traffic timeline */}
            <Card>
              <div className="border-b border-socialx-border px-5 py-3.5">
                <h2 className="text-sm font-semibold text-white">Request traffic — 14 days</h2>
                <p className="mt-0.5 text-[11px] text-zinc-500">Green bars are accepted calls, red bars are rejected calls.</p>
              </div>
              {status.requestTimeline.length === 0 ? (
                <EmptyState title="No traffic yet" message="Once the website calls the API, its daily traffic appears here." />
              ) : (
                <div className="flex h-44 items-end gap-1.5 px-5 py-4">
                  {status.requestTimeline.map((d) => {
                    const totalHeight = ((d.success + d.failure) / timelineMax) * 100;
                    const failShare = d.success + d.failure > 0 ? (d.failure / (d.success + d.failure)) * 100 : 0;
                    return (
                      <Tooltip key={d.day} label={`${d.day} · ${d.success} ok · ${d.failure} failed`}>
                        <div className="flex h-full flex-1 flex-col justify-end">
                          <div
                            className="flex w-full flex-col justify-end overflow-hidden"
                            style={{ height: `${Math.max(4, totalHeight)}%` }}
                          >
                            {failShare > 0 ? (
                              <div className="w-full bg-socialx-red" style={{ height: `${failShare}%` }} />
                            ) : null}
                            <div className="w-full flex-1 bg-emerald-500/70" />
                          </div>
                        </div>
                      </Tooltip>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* Two-key reminder */}
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <IconSpark size={16} className="mt-0.5 shrink-0 text-socialx-red" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white">This website connects with two keys only</h2>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
                  The website sends <span className="font-mono text-zinc-300">Authorization: Bearer &lt;API Key&gt;</span> to{" "}
                  <span className="font-mono text-zinc-300">{defaultBaseUrl}</span>. SocialX identifies it by key hash, checks the granted scope on every endpoint, and logs each call — no Client ID or Client Secret involved.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge tone="info">{status.website.apiKeyPrefix}</Badge>
                  <Badge tone={status.website.status === "active" ? "success" : "danger"}>{status.website.status}</Badge>
                  <Badge tone="neutral">{status.website.permissionsCount} permissions</Badge>
                  {status.website.lastUsedAt ? <Badge tone="neutral">last used {relativeTime(status.website.lastUsedAt)}</Badge> : <Badge tone="warning">never used</Badge>}
                </div>
              </div>
            </div>
          </Card>
        </>
      ) : !probing && selectedWebsite ? (
        <Card className="p-10 text-center">
          <IconLock size={20} className="mx-auto text-zinc-600" />
          <p className="mt-3 text-sm font-medium text-zinc-300">Probe this website to see its live status</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-zinc-500">
            Selecting a website runs a real probe of every read-only SocialX endpoint using its granted scope, then reports what works, what fails, and which permissions are still missing.
          </p>
          <Button className="mt-4" variant="primary" size="sm" onClick={() => void runProbe(selectedWebsite.id)}>
            <IconRefresh size={13} /> Run connection probe
          </Button>
        </Card>
      ) : null}
    </div>
  );
}

void IconExternal;
void Input;
