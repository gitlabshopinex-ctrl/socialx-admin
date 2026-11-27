"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { IconChevron, IconClose, IconInfo } from "./icons";

/* ------------------------------- avatar --------------------------- */

const AVATAR_TONES = [
  "from-rose-500/30 to-rose-500/10 text-rose-200",
  "from-sky-500/30 to-sky-500/10 text-sky-200",
  "from-emerald-500/30 to-emerald-500/10 text-emerald-200",
  "from-amber-500/30 to-amber-500/10 text-amber-200",
  "from-violet-500/30 to-violet-500/10 text-violet-200",
];

export function Avatar({
  name,
  src,
  size = 32,
  square,
}: {
  name: string;
  src?: string | null;
  size?: number;
  square?: boolean;
}) {
  const initials = name
    .split(/[\s.@_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const tone = AVATAR_TONES[(name.charCodeAt(0) || 0) % AVATAR_TONES.length];
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden bg-gradient-to-br font-semibold ${tone} ${
        square ? "rounded-lg" : "rounded-full"
      }`}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.36) }}
      title={name}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        initials || "?"
      )}
    </span>
  );
}

export function AvatarStack({ people, max = 4 }: { people: { displayName: string; avatarUrl?: string | null }[]; max?: number }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className="flex items-center">
      {shown.map((person, index) => (
        <span key={`${person.displayName}-${index}`} className="-ml-2 first:ml-0 ring-2 ring-socialx-panel rounded-full">
          <Avatar name={person.displayName} src={person.avatarUrl} size={26} />
        </span>
      ))}
      {extra > 0 ? (
        <span className="-ml-2 grid h-[26px] w-[26px] place-items-center rounded-full bg-zinc-800 text-[10px] text-zinc-300 ring-2 ring-socialx-panel">
          +{extra}
        </span>
      ) : null}
    </div>
  );
}

/* -------------------------------- tabs ---------------------------- */

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg border border-socialx-border bg-socialx-surface p-1">
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            onClick={() => onChange(tab.value)}
            className={`relative rounded-md px-3.5 py-1.5 text-sm font-medium transition-all duration-200 ${
              active ? "bg-socialx-red/15 text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
            }`}
          >
            {tab.label}
            {typeof tab.count === "number" ? (
              <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] tabular-nums ${active ? "bg-socialx-red/25 text-red-100" : "bg-zinc-800 text-zinc-400"}`}>
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------ tooltip --------------------------- */

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>
      <span aria-describedby={open ? id : undefined} className="inline-flex">{children}</span>
      {open ? (
        <span
          id={id}
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-[240px] -translate-x-1/2 rounded-md border border-socialx-border bg-zinc-900 px-2.5 py-1.5 text-[11px] leading-snug text-zinc-200 shadow-xl animate-fade-in"
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}

export function InfoHint({ label }: { label: string }) {
  return (
    <Tooltip label={label}>
      <span className="text-zinc-600 transition hover:text-zinc-400">
        <IconInfo size={13} />
      </span>
    </Tooltip>
  );
}

/* ----------------------------- side panel ------------------------- */

export function SidePanel({
  open,
  title,
  subtitle,
  onClose,
  children,
  width = "max-w-2xl",
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button className="absolute inset-0 bg-black/70 backdrop-blur-[2px] animate-fade-in" onClick={onClose} aria-label="Close panel" />
      <aside className={`relative flex h-full w-full ${width} flex-col border-l border-socialx-border bg-socialx-surface shadow-2xl animate-slide-in`}>
        <header className="flex items-start justify-between gap-4 border-b border-socialx-border px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-white">{title}</h2>
            {subtitle ? <p className="mt-0.5 truncate text-xs text-zinc-500">{subtitle}</p> : null}
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-zinc-500 transition hover:bg-white/5 hover:text-white" aria-label="Close">
            <IconClose size={16} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </aside>
    </div>
  );
}

/* ------------------------------ sections -------------------------- */

export function Section({
  title,
  description,
  actions,
  children,
  hint,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-socialx-border bg-socialx-panel">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-socialx-border px-5 py-3.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-white">{title}</h2>
          {hint ? <InfoHint label={hint} /> : null}
          {description ? <span className="hidden text-xs text-zinc-500 sm:inline">· {description}</span> : null}
        </div>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}

export function KeyValue({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-[11px] uppercase tracking-wide text-zinc-500">{item.label}</dt>
          <dd className="mt-1 break-words text-sm text-zinc-200">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StatusDot({ tone, label }: { tone: "success" | "danger" | "warning" | "neutral"; label: string }) {
  const colors = {
    success: "bg-emerald-400",
    danger: "bg-socialx-red",
    warning: "bg-amber-400",
    neutral: "bg-zinc-500",
  };
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
      <span className={`h-1.5 w-1.5 rounded-full ${colors[tone]} ${tone === "danger" ? "animate-pulse-soft" : ""}`} />
      {label}
    </span>
  );
}

export function Progress({ value, tone = "accent" }: { value: number; tone?: "accent" | "success" | "warning" }) {
  const colors = {
    accent: "from-socialx-red/60 to-socialx-red",
    success: "from-emerald-500/60 to-emerald-400",
    warning: "from-amber-500/60 to-amber-400",
  };
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
      <div
        className={`h-full rounded-full bg-gradient-to-r transition-all duration-700 ${colors[tone]}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

/* ------------------------------- charts --------------------------- */

export type Point = { label: string; count: number };

export function BarChart({ data, height = 180, emptyLabel = "No data in this range" }: { data: Point[]; height?: number; emptyLabel?: string }) {
  const max = Math.max(1, ...data.map((point) => point.count));
  const [hover, setHover] = useState<number | null>(null);
  if (data.length === 0) {
    return <div className="grid place-items-center text-xs text-zinc-600" style={{ height }}>{emptyLabel}</div>;
  }
  return (
    <div className="relative px-5 pb-4 pt-5" style={{ height }}>
      <div className="flex h-full items-end gap-[3px]">
        {data.map((point, index) => (
          <div
            key={point.label}
            className="group relative flex h-full flex-1 flex-col justify-end"
            onMouseEnter={() => setHover(index)}
            onMouseLeave={() => setHover(null)}
          >
            {hover === index ? (
              <div className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded border border-socialx-border bg-zinc-900 px-2 py-1 text-[10px] text-zinc-200 shadow-lg">
                {point.label}: <span className="font-semibold text-white">{point.count}</span>
              </div>
            ) : null}
            <div
              className="w-full rounded-t bg-gradient-to-t from-socialx-red/25 to-socialx-red/80 transition-all duration-300 group-hover:from-socialx-red/50 group-hover:to-socialx-red"
              style={{ height: `${Math.max(2, (point.count / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[9px] text-zinc-600">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function AreaChart({ data, height = 150, emptyLabel = "No data in this range" }: { data: Point[]; height?: number; emptyLabel?: string }) {
  const gradientId = useId();
  const path = useMemo(() => {
    if (data.length === 0) return null;
    const max = Math.max(1, ...data.map((p) => p.count));
    const width = 100;
    const step = data.length > 1 ? width / (data.length - 1) : width;
    const points = data.map((point, index) => ({
      x: index * step,
      y: 100 - (point.count / max) * 92 - 4,
    }));
    const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
    const area = `${line} L${width},100 L0,100 Z`;
    return { line, area };
  }, [data]);
  if (!path) {
    return <div className="grid place-items-center text-xs text-zinc-600" style={{ height }}>{emptyLabel}</div>;
  }
  return (
    <div className="px-5 pb-4 pt-5" style={{ height }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-socialx-red)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--color-socialx-red)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={path.area} fill={`url(#${gradientId})`} />
        <path d={path.line} fill="none" stroke="var(--color-socialx-red)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-2 flex justify-between text-[9px] text-zinc-600">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function BreakdownList({ data, total }: { data: { label: string; count: number }[]; total?: number }) {
  const sum = total ?? data.reduce((acc, item) => acc + item.count, 0);
  const max = Math.max(1, ...data.map((item) => item.count));
  if (data.length === 0) return <p className="px-5 py-8 text-center text-xs text-zinc-600">Nothing to break down yet.</p>;
  return (
    <ul className="space-y-3 px-5 py-4">
      {data.map((item) => (
        <li key={item.label}>
          <div className="flex items-center justify-between text-xs">
            <span className="capitalize text-zinc-300">{item.label.replace(/_/g, " ")}</span>
            <span className="tabular-nums text-zinc-500">
              {item.count}
              {sum > 0 ? <span className="ml-1.5 text-zinc-600">{Math.round((item.count / sum) * 100)}%</span> : null}
            </span>
          </div>
          <div className="mt-1.5">
            <Progress value={(item.count / max) * 100} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* -------------------------- date range picker --------------------- */

export const RANGE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "custom", label: "Custom" },
];

export function DateRangePicker({
  value,
  from,
  to,
  onChange,
}: {
  value: string;
  from: string;
  to: string;
  onChange: (next: { range: string; from?: string; to?: string }) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-lg border border-socialx-border bg-socialx-surface p-0.5">
        {RANGE_PRESETS.map((preset) => (
          <button
            key={preset.value}
            onClick={() => onChange({ range: preset.value, from, to })}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              value === preset.value ? "bg-socialx-red/15 text-white" : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>
      {value === "custom" ? (
        <div className="flex items-center gap-1.5 animate-fade-in">
          <input
            type="date"
            value={from}
            onChange={(event) => onChange({ range: "custom", from: event.target.value, to })}
            className="rounded-md border border-socialx-border bg-black px-2 py-1 text-xs text-zinc-200 focus:border-socialx-red focus:outline-none"
          />
          <span className="text-xs text-zinc-600">→</span>
          <input
            type="date"
            value={to}
            onChange={(event) => onChange({ range: "custom", from, to: event.target.value })}
            className="rounded-md border border-socialx-border bg-black px-2 py-1 text-xs text-zinc-200 focus:border-socialx-red focus:outline-none"
          />
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------- collapsible ------------------------- */

export function Collapsible({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-socialx-border bg-black/30">
      <button onClick={() => setOpen((current) => !current)} className="flex w-full items-center justify-between px-4 py-2.5 text-left">
        <span className="text-xs font-medium text-zinc-200">{title}</span>
        <span className={`text-zinc-500 transition-transform duration-200 ${open ? "rotate-90" : ""}`}>
          <IconChevron size={14} />
        </span>
      </button>
      {open ? <div className="border-t border-socialx-border px-4 py-3 animate-fade-in">{children}</div> : null}
    </div>
  );
}

/** Copyable monospace id chip. */
export function IdChip({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <Tooltip label={copied ? "Copied" : `Copy ${label ?? "id"}`}>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            timer.current = setTimeout(() => setCopied(false), 1500);
          } catch {
            /* clipboard unavailable */
          }
        }}
        className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
      >
        {value.slice(0, 8)}
      </button>
    </Tooltip>
  );
}
