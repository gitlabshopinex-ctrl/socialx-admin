"use client";

/**
 * Admin Console -> Admin Backend client.
 * The browser never talks to SocialX and never holds a privileged token: the
 * admin backend mints the assertion token and performs every SocialX call.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export class AdminApiError extends Error {
  status: number;
  code: string;
  requiredPermission?: string;
  missing?: string[];
  socialxStatus?: number;
  constructor(status: number, code: string, message: string, extra: { requiredPermission?: string; missing?: string[]; socialxStatus?: number } = {}) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
    this.requiredPermission = extra.requiredPermission;
    this.missing = extra.missing;
    this.socialxStatus = extra.socialxStatus;
  }
}

function csrfToken(): string {
  if (typeof document === "undefined") return "";
  const name = "sx_admin_session.csrf";
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : "";
}

export type AdminFetchInit = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  retries?: number;
};

export async function adminFetch<T = unknown>(path: string, init: AdminFetchInit = {}): Promise<T> {
  const method = init.method ?? "GET";
  const maxAttempts = method === "GET" ? (init.retries ?? 2) + 1 : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
      const response = await fetch(path.startsWith("/") ? path : `/admin-api/${path}`, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        signal: init.signal,
        headers: {
          "content-type": "application/json",
          ...(method !== "GET" ? { "x-admin-csrf": csrfToken() } : {}),
        },
        body: init.body === undefined || method === "GET" ? undefined : JSON.stringify(init.body),
      });

      const text = await response.text();
      let payload: unknown = undefined;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = { raw: text };
        }
      }

      if (response.status === 401 && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("sx-admin-session-expired"));
      }

      if (!response.ok) {
        const err = (payload as { error?: Record<string, string | string[] | number> })?.error ?? {};
        throw new AdminApiError(
          response.status,
          String(err.code ?? "request_failed"),
          String(err.message ?? `Request failed with ${response.status}`),
          {
            requiredPermission: typeof err.requiredPermission === "string" ? err.requiredPermission : undefined,
            missing: Array.isArray(err.missing) ? (err.missing as string[]) : undefined,
            socialxStatus: typeof err.socialxStatus === "number" ? err.socialxStatus : undefined,
          },
        );
      }
      return payload as T;
    } catch (error) {
      lastError = error;
      if (error instanceof AdminApiError && error.status < 500 && error.status !== 429) throw error;
      if (error instanceof DOMException && error.name === "AbortError") throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new AdminApiError(500, "unknown", "Request failed");
}

export type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
};

type Validator<T> = { safeParse: (value: unknown) => { success: boolean; data?: T; error?: unknown } };

export function useResource<T>(options: {
  path: string;
  query?: Record<string, string | number | undefined>;
  schema?: Validator<T>;
  pollMs?: number;
  enabled?: boolean;
}) {
  const { path, query, schema, pollMs, enabled = true } = options;
  const [data, setData] = useState<T | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<AdminApiError | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const queryKey = useMemo(() => JSON.stringify(query ?? {}), [query]);
  const mounted = useRef(true);
  const inFlight = useRef<AbortController | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "refresh") => {
      if (!enabled) return;
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      if (mode === "initial") setLoading(true);
      else setRefreshing(true);
      try {
        const search = new URLSearchParams();
        const parsed: Record<string, string | number | undefined> = JSON.parse(queryKey);
        for (const [key, value] of Object.entries(parsed)) {
          if (value !== undefined && value !== "") search.set(key, String(value));
        }
        const suffix = search.toString() ? `?${search.toString()}` : "";
        const payload = await adminFetch<T>(`${path}${suffix}`, { signal: controller.signal });
        if (schema) {
          const validated = schema.safeParse(payload);
          if (!validated.success) {
            throw new AdminApiError(502, "invalid_response", "SocialX returned data that failed contract validation");
          }
          setData(validated.data ?? null);
        } else {
          setData(payload);
        }
        const paginated = (payload as { pagination?: Pagination })?.pagination;
        if (paginated) setPagination(paginated);
        setError(null);
        setLastUpdated(Date.now());
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") return;
        setError(
          caught instanceof AdminApiError
            ? caught
            : new AdminApiError(500, "unknown", caught instanceof Error ? caught.message : "Unexpected error"),
        );
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [path, queryKey, enabled],
  );

  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load("initial"));
    return () => {
      mounted.current = false;
      inFlight.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    if (!pollMs || pollMs < 5000) return;
    const timer = setInterval(() => void load("refresh"), pollMs);
    return () => clearInterval(timer);
  }, [pollMs, load]);

  return { data, pagination, loading, refreshing, error, lastUpdated, refresh: () => load("refresh") };
}

export function formatBytes(bytes: number | null | undefined): string {
  const value = bytes ?? 0;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let index = 0;
  let number = value;
  while (number >= 1024 && index < units.length - 1) {
    number /= 1024;
    index += 1;
  }
  return `${number.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value).getTime();
  if (Number.isNaN(date)) return "—";
  const diff = Date.now() - date;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
