"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type InputHTMLAttributes, type ReactNode } from "react";
import type { Pagination } from "@/admin/api";

/* ------------------------------ toasts ------------------------------ */

type Toast = { id: number; title: string; description?: string; tone: "success" | "error" | "info" };
type ToastContextValue = { push: (toast: Omit<Toast, "id">) => void };

const ToastContext = createContext<ToastContextValue>({ push: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((toast: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { ...toast, id }]);
    setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 6000);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-6 right-6 z-50 flex w-80 flex-col gap-3">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-lg border px-4 py-3 text-sm shadow-2xl backdrop-blur ${
              toast.tone === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100"
                : toast.tone === "error"
                  ? "border-socialx-red/50 bg-socialx-red/10 text-red-100"
                  : "border-zinc-700 bg-zinc-900/90 text-zinc-100"
            }`}
          >
            <p className="font-medium">{toast.title}</p>
            {toast.description ? <p className="mt-1 text-xs opacity-80">{toast.description}</p> : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

/* ------------------------------ primitives -------------------------- */

export function Button({
  children,
  onClick,
  variant = "default",
  size = "md",
  disabled,
  type = "button",
  className = "",
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "default" | "primary" | "danger" | "ghost" | "subtle";
  size?: "sm" | "md";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  title?: string;
}) {
  const variants: Record<string, string> = {
    default: "border border-zinc-700 bg-zinc-900 text-zinc-100 hover:border-zinc-500 hover:bg-zinc-800",
    primary: "bg-socialx-red text-white hover:bg-socialx-red-dark border border-socialx-red",
    danger: "border border-socialx-red/60 bg-socialx-red/10 text-socialx-red hover:bg-socialx-red/20",
    ghost: "text-zinc-400 hover:text-white",
    subtle: "border border-zinc-800 bg-black text-zinc-300 hover:border-zinc-600 hover:text-white",
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 ${
        size === "sm" ? "px-2.5 py-1.5 text-xs" : "px-4 py-2 text-sm"
      } ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "danger" | "success" | "warning" | "info" }) {
  const tones: Record<string, string> = {
    neutral: "bg-zinc-800 text-zinc-300",
    danger: "bg-socialx-red/15 text-socialx-red",
    success: "bg-emerald-500/15 text-emerald-300",
    warning: "bg-amber-500/15 text-amber-300",
    info: "bg-sky-500/15 text-sky-300",
  };
  return <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-socialx-border bg-socialx-panel transition-colors duration-200 ${className}`}>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
  loading,
  icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "danger" | "success" | "warning";
  loading?: boolean;
  icon?: ReactNode;
}) {
  const tones: Record<string, string> = {
    default: "text-white",
    danger: "text-socialx-red",
    success: "text-emerald-400",
    warning: "text-amber-400",
  };
  return (
    <Card className={`group relative animate-rise border-t-2 p-5 transition-colors hover:border-zinc-700 ${
      tone === "danger"
        ? "border-t-socialx-red"
        : tone === "warning"
          ? "border-t-amber-500"
          : tone === "success"
            ? "border-t-emerald-500"
            : "border-t-socialx-border hover:border-t-socialx-red"
    }`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{label}</p>
        {icon ? (
          <span className={`shrink-0 transition-colors ${tone === "danger" ? "text-socialx-red" : "text-zinc-600 group-hover:text-socialx-red"}`}>
            {icon}
          </span>
        ) : null}
      </div>
      {loading ? (
        <div className="mt-3 h-8 w-24 shimmer" />
      ) : (
        <p className={`mt-2.5 text-[28px] font-semibold leading-none tracking-tight tabular-nums ${tones[tone]}`}>
          {typeof value === "number" ? value.toLocaleString() : value}
        </p>
      )}
      {hint ? <p className="mt-2 text-xs text-zinc-500">{hint}</p> : null}
    </Card>
  );
}

export function Input({
  value,
  onChange,
  placeholder,
  type = "text",
  className = "",
  required,
  disabled,
  inputMode,
  autoComplete,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  maxLength?: number;
}) {
  return (
    <input
      type={type}
      value={value}
      required={required}
      placeholder={placeholder}
      disabled={disabled}
      inputMode={inputMode}
      autoComplete={autoComplete}
      maxLength={maxLength}
      onChange={(event) => onChange(event.target.value)}
      className={`w-full rounded-lg border border-socialx-border bg-black px-3 py-2 text-sm text-white transition-colors placeholder:text-zinc-600 hover:border-zinc-700 focus:border-socialx-red focus:outline-none disabled:opacity-50 ${className}`}
    />
  );
}

export function Select({
  value,
  onChange,
  options,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`cursor-pointer rounded-lg border border-socialx-border bg-black px-3 py-2 text-sm text-zinc-200 transition-colors hover:border-zinc-700 focus:border-socialx-red focus:outline-none ${className}`}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled,
  label,
  description,
  tone = "default",
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  description?: string;
  tone?: "default" | "danger";
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-socialx-border bg-black/40 px-4 py-3">
      <div>
        <p className="text-sm font-medium text-zinc-100">{label}</p>
        {description ? <p className="mt-1 text-xs text-zinc-500">{description}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40 ${
          checked ? (tone === "danger" ? "bg-socialx-red" : "bg-emerald-500") : "bg-zinc-700"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? "left-[22px]" : "left-0.5"}`}
        />
      </button>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`rounded-md shimmer ${className}`} />;
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="flex items-center gap-4 px-4 py-3">
          {Array.from({ length: cols }).map((__, colIndex) => (
            <Skeleton key={colIndex} className={`h-4 ${colIndex === 0 ? "w-40" : "flex-1"}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: { message: string; code?: string; requiredPermission?: string }; onRetry?: () => void }) {
  return (
    <div className="m-4 animate-fade-in rounded-lg border border-socialx-red/35 bg-socialx-red/[0.06] p-5">
      <p className="text-sm font-semibold text-socialx-red">SocialX API error</p>
      <p className="mt-2 text-sm text-zinc-300">{error.message}</p>
      {error.requiredPermission ? (
        <p className="mt-2 text-xs text-zinc-500">Required SocialX permission: {error.requiredPermission}</p>
      ) : null}
      {error.code ? <p className="mt-1 font-mono text-[11px] text-zinc-600">code: {error.code}</p> : null}
      {onRetry ? (
        <Button className="mt-4" size="sm" onClick={onRetry}>
          Retry request
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ message, title = "Nothing to show" }: { message: string; title?: string }) {
  return (
    <div className="animate-fade-in px-6 py-16 text-center">
      <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-socialx-border bg-black/40 text-zinc-600">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M8 15h5" />
        </svg>
      </div>
      <p className="mt-3 text-sm font-medium text-zinc-300">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-zinc-500">{message}</p>
    </div>
  );
}

export function Modal({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-socialx-border bg-socialx-panel shadow-2xl animate-rise">
        <div className="flex items-center justify-between border-b border-socialx-border px-5 py-3">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <button onClick={onClose} className="text-zinc-500 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

function ConfirmDialogInner({
  open,
  title,
  body,
  confirmLabel = "Confirm",
  tone = "danger",
  busy,
  fields = [],
  onCancel,
  onConfirm,
  impact,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel?: string;
  tone?: "danger" | "default";
  busy?: boolean;
  fields?: { key: string; label: string; type?: "text" | "textarea" | "select" | "number"; options?: { value: string; label: string }[]; required?: boolean; placeholder?: string }[];
  onCancel: () => void;
  onConfirm: (values: Record<string, string>) => void;
  impact?: string;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  return (
    <Modal open={open} title={title} onClose={busy ? () => undefined : onCancel}>
      <p className="text-sm leading-relaxed text-zinc-300">{body}</p>
      {impact ? <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{impact}</p> : null}
      <div className="mt-4 space-y-3">
        {fields.map((field) => (
          <label key={field.key} className="block">
            <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">{field.label}</span>
            {field.type === "textarea" ? (
              <textarea
                value={values[field.key] ?? ""}
                required={field.required}
                placeholder={field.placeholder}
                onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                className="mt-1 w-full rounded-md border border-socialx-border bg-black px-3 py-2 text-sm text-white focus:border-socialx-red focus:outline-none"
                rows={3}
              />
            ) : field.type === "select" ? (
              <select
                value={values[field.key] ?? ""}
                required={field.required}
                onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                className="mt-1 w-full rounded-md border border-socialx-border bg-black px-3 py-2 text-sm text-white focus:border-socialx-red focus:outline-none"
              >
                <option value="">Select…</option>
                {(field.options ?? []).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                value={values[field.key] ?? ""}
                type={field.type === "number" ? "number" : "text"}
                required={field.required}
                placeholder={field.placeholder}
                onChange={(next) => setValues((current) => ({ ...current, [field.key]: next }))}
                className="mt-1"
              />
            )}
          </label>
        ))}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="subtle" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant={tone === "danger" ? "primary" : "default"}
          disabled={busy}
          onClick={() => onConfirm(values)}
        >
          {busy ? "Calling SocialX API…" : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function ConfirmDialog(props: Parameters<typeof ConfirmDialogInner>[0]) {
  if (!props.open) return null;
  return <ConfirmDialogInner key={props.title} {...props} />;
}

export function PaginationControls({
  pagination,
  onPage,
}: {
  pagination: Pagination | null;
  onPage: (page: number) => void;
}) {
  if (!pagination) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-socialx-border px-4 py-3 text-xs text-zinc-500">
      <span>
        {pagination.total.toLocaleString()} records · page {pagination.page}
        {pagination.totalPages > 0 ? ` of ${pagination.totalPages}` : ""}
      </span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="subtle" disabled={!pagination.hasPrevious} onClick={() => onPage(pagination.page - 1)}>
          Previous
        </Button>
        <Button size="sm" variant="subtle" disabled={!pagination.hasNext} onClick={() => onPage(pagination.page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-white">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-zinc-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
