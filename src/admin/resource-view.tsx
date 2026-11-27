"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AdminApiError, adminFetch, useResource } from "@/admin/api";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  PaginationControls,
  Select,
  TableSkeleton,
  useToast,
} from "@/admin/ui";
import { roleHasPermission, type Permission } from "@/contracts/rbac";
import type { AdminSessionView } from "@/contracts/session";

export type ConfirmField = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "select" | "number";
  options?: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
};

export type ResourceColumn<T> = {
  key: string;
  label: string;
  render?: (row: T) => ReactNode;
  className?: string;
};

export type ResourceAction<T> = {
  id: string;
  label: string;
  tone?: "default" | "danger" | "primary";
  permission?: Permission;
  /** Return null to skip confirmation. */
  confirm?: (row: T) => { title: string; body: string; impact?: string; fields?: ConfirmField[]; confirmLabel?: string } | null;
  request: (row: T, values: Record<string, string>) => { method: "POST" | "PATCH" | "DELETE"; path: string; body?: unknown };
  successMessage?: (row: T, result: unknown) => string;
};

export type FilterSpec = {
  key: string;
  label: string;
  options: { value: string; label: string }[];
};

/** Row-independent action rendered in the toolbar (e.g. purge expired stories). */
export type BulkAction = {
  id: string;
  label: string;
  tone?: "default" | "danger" | "primary";
  permission?: Permission;
  confirm?: { title: string; body: string; impact?: string; fields?: ConfirmField[]; confirmLabel?: string };
  request: (values: Record<string, string>) => { method: "POST" | "PATCH" | "DELETE"; path: string; body?: unknown };
  successMessage?: string;
};

/** A SocialX list response validator (paginated envelope). */
type ListValidator<T> = {
  safeParse: (value: unknown) => { success: boolean; data?: { data: T[] }; error?: unknown };
};

export function ResourceView<T>({
  session,
  title,
  description,
  endpoint,
  schema,
  columns,
  actions = [],
  filters = [],
  searchPlaceholder = "Search…",
  defaultQuery,
  pageSize = 20,
  pollMs = 0,
  emptyMessage = "No records returned by the SocialX API.",
  rowKey,
  extraToolbar,
  bulkActions = [],
}: {
  session: AdminSessionView;
  title: string;
  description?: string;
  endpoint: string;
  schema: ListValidator<T>;
  columns: ResourceColumn<T>[];
  actions?: ResourceAction<T>[];
  filters?: FilterSpec[];
  searchPlaceholder?: string;
  defaultQuery?: Record<string, string | number | undefined>;
  pageSize?: number;
  pollMs?: number;
  emptyMessage?: string;
  rowKey?: (row: T) => string;
  extraToolbar?: ReactNode;
  bulkActions?: BulkAction[];
}) {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filterState, setFilterState] = useState<Record<string, string>>({});
  const [live, setLive] = useState(false);
  const [pending, setPending] = useState<{ row: T; action: ResourceAction<T> } | null>(null);
  const [pendingBulk, setPendingBulk] = useState<BulkAction | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useMemo(
    () => ({ page, pageSize, q: search || undefined, ...defaultQuery, ...filterState }),
    [page, pageSize, search, defaultQuery, filterState],
  );

  const resource = useResource<unknown>({
    path: endpoint,
    query,
    schema,
    pollMs: live ? pollMs || 15000 : 0,
  });

  const rows = ((resource.data as { data?: T[] } | null)?.data ?? []) as T[];

  const visibleActions = (row: T) =>
    actions.filter((action) => !action.permission || roleHasPermission(session.role, action.permission));

  async function runAction(row: T, action: ResourceAction<T>, values: Record<string, string>) {
    setBusy(true);
    try {
      const request = action.request(row, values);
      const result = await adminFetch<Record<string, unknown>>(request.path, {
        method: request.method,
        body: request.body,
      });
      toast.push({
        tone: "success",
        title: "SocialX API accepted the request",
        description:
          action.successMessage?.(row, result) ?? (result?.summary as string) ?? `${action.label} executed by SocialX`,
      });
      setPending(null);
      await resource.refresh();
    } catch (error) {
      const message =
        error instanceof AdminApiError
          ? `${error.message}${error.requiredPermission ? ` (requires ${error.requiredPermission})` : ""}`
          : error instanceof Error
            ? error.message
            : "Request failed";
      toast.push({ tone: "error", title: "Action rejected", description: message });
      setPending(null);
    } finally {
      setBusy(false);
    }
  }

  async function runBulk(action: BulkAction, values: Record<string, string>) {
    setBusy(true);
    try {
      const request = action.request(values);
      const result = await adminFetch<Record<string, unknown>>(request.path, {
        method: request.method,
        body: request.body,
      });
      toast.push({
        tone: "success",
        title: "SocialX API accepted the request",
        description: action.successMessage ?? (result?.summary as string) ?? "Operation completed",
      });
      setPendingBulk(null);
      await resource.refresh();
    } catch (error) {
      const message = error instanceof AdminApiError ? error.message : error instanceof Error ? error.message : "Request failed";
      toast.push({ tone: "error", title: "Action rejected", description: message });
      setPendingBulk(null);
    } finally {
      setBusy(false);
    }
  }

  const permittedBulk = bulkActions.filter(
    (action) => !action.permission || roleHasPermission(session.role, action.permission),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            {extraToolbar}
            {permittedBulk.map((action) => (
              <Button
                key={action.id}
                size="sm"
                variant={action.tone === "danger" ? "danger" : action.tone === "primary" ? "primary" : "subtle"}
                onClick={() => (action.confirm ? setPendingBulk(action) : void runBulk(action, {}))}
              >
                {action.label}
              </Button>
            ))}
            <Button
              size="sm"
              variant={live ? "primary" : "subtle"}
              onClick={() => setLive((current) => !current)}
              title="Poll the SocialX API for fresh data"
            >
              {live ? "Live refresh on" : "Live refresh off"}
            </Button>
            <Button size="sm" variant="subtle" onClick={() => resource.refresh()} disabled={resource.refreshing}>
              {resource.refreshing ? "Refreshing…" : "Refresh"}
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-socialx-border px-4 py-3">
          <div className="min-w-[220px] flex-1">
            <Input value={searchInput} onChange={setSearchInput} placeholder={searchPlaceholder} />
          </div>
          {filters.map((filter) => (
            <label key={filter.key} className="flex items-center gap-2 text-xs text-zinc-500">
              <span className="uppercase tracking-wide">{filter.label}</span>
              <Select
                value={filterState[filter.key] ?? "all"}
                onChange={(value) => {
                  setFilterState((current) => ({ ...current, [filter.key]: value }));
                  setPage(1);
                }}
                options={filter.options}
              />
            </label>
          ))}
          {resource.lastUpdated ? (
            <span className="ml-auto text-[11px] text-zinc-600">
              synced {new Date(resource.lastUpdated).toLocaleTimeString()} · via /admin-api
            </span>
          ) : null}
        </div>

        {resource.error ? <ErrorState error={resource.error} onRetry={() => resource.refresh()} /> : null}

        {resource.loading ? (
          <TableSkeleton rows={6} cols={Math.min(columns.length + 1, 6)} />
        ) : rows.length === 0 && !resource.error ? (
          <EmptyState message={emptyMessage} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-socialx-border text-[11px] uppercase tracking-wide text-zinc-500">
                  {columns.map((column) => (
                    <th key={column.key} className={`px-4 py-3 font-medium ${column.className ?? ""}`}>
                      {column.label}
                    </th>
                  ))}
                  {actions.length > 0 ? <th className="px-4 py-3 text-right font-medium">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-socialx-border">
                {rows.map((row, index) => {
                  const key = rowKey ? rowKey(row) : String((row as { id?: string })?.id ?? index);
                  return (
                    <tr key={key} className="transition hover:bg-white/[0.02]">
                      {columns.map((column) => (
                        <td key={column.key} className={`px-4 py-3 align-top text-zinc-300 ${column.className ?? ""}`}>
                          {column.render
                            ? column.render(row)
                            : String((row as Record<string, unknown>)[column.key] ?? "—")}
                        </td>
                      ))}
                      {actions.length > 0 ? (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            {visibleActions(row).map((action) => (
                              <Button
                                key={action.id}
                                size="sm"
                                variant={action.tone === "danger" ? "danger" : action.tone === "primary" ? "primary" : "subtle"}
                                onClick={() => {
                                  const confirm = action.confirm?.(row);
                                  if (!confirm) {
                                    void runAction(row, action, {});
                                  } else {
                                    setPending({ row, action });
                                  }
                                }}
                              >
                                {action.label}
                              </Button>
                            ))}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationControls pagination={resource.pagination} onPage={setPage} />
      </Card>

      {pendingBulk ? (
        <ConfirmDialog
          open
          busy={busy}
          tone={pendingBulk.tone === "danger" ? "danger" : "default"}
          title={pendingBulk.confirm?.title ?? pendingBulk.label}
          body={pendingBulk.confirm?.body ?? ""}
          impact={pendingBulk.confirm?.impact}
          confirmLabel={pendingBulk.confirm?.confirmLabel ?? "Send to SocialX API"}
          fields={pendingBulk.confirm?.fields ?? []}
          onCancel={() => setPendingBulk(null)}
          onConfirm={(values) => void runBulk(pendingBulk, values)}
        />
      ) : null}

      {pending ? (
        <ConfirmDialog
          open
          busy={busy}
          tone={pending.action.tone === "danger" ? "danger" : "default"}
          title={pending.action.confirm?.(pending.row)?.title ?? pending.action.label}
          body={pending.action.confirm?.(pending.row)?.body ?? ""}
          impact={pending.action.confirm?.(pending.row)?.impact}
          confirmLabel={pending.action.confirm?.(pending.row)?.confirmLabel ?? "Send to SocialX API"}
          fields={pending.action.confirm?.(pending.row)?.fields ?? []}
          onCancel={() => setPending(null)}
          onConfirm={(values) => void runAction(pending.row, pending.action, values)}
        />
      ) : null}

      <p className="text-xs text-zinc-600">
        Every action on this page is executed by the SocialX platform API with a 60-second assertion token signed by the
        Admin Console backend. Nothing is written directly to SocialX storage.
      </p>
    </div>
  );
}
