"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { adminFetch, AdminApiError } from "@/admin/api";
import { Badge, Button, ToastProvider } from "@/admin/ui";
import { SessionProvider, useSession } from "@/admin/components/session-context";
import { ThemeProvider, useTheme } from "@/admin/components/theme-context";
import { Avatar, Tooltip } from "@/admin/components/ui-pro";
import {
  IconActivity, IconAlert, IconBan, IconBell, IconChat, IconChatAccounts, IconChevron, IconClock, IconCode,
  IconComment, IconDashboard, IconDatabase, IconExternal, IconFlag, IconGavel, IconGroup, IconHistory, IconLock,
  IconLogout, IconMedia, IconMenu, IconMessageFlag, IconMoon, IconPost, IconRefresh, IconScroll, IconSearch, IconServer,
  IconShield, IconShieldAlert, IconSliders, IconSpark, IconStory, IconSun, IconThreads, IconUserCog, IconUsers, IconBadgeCheck,
} from "@/admin/components/icons";
import { ROLE_LABELS } from "@/contracts/rbac";
import type { AdminSessionView } from "@/contracts/session";

type NavItem = {
  href: string;
  label: string;
  permission?: string;
  group: string;
  icon: (props: { size?: number }) => ReactNode;
  keywords?: string;
};

const NAV: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", permission: "stats:read", group: "Overview", icon: IconDashboard, keywords: "stats metrics home" },

  { href: "/admin/accounts", label: "All Accounts", permission: "accounts:read", group: "Account Control", icon: IconShieldAlert, keywords: "block ban suspend unblock restrict users" },
  { href: "/admin/accounts/history", label: "Block & Ban History", permission: "accounts:history:read", group: "Account Control", icon: IconHistory, keywords: "restriction audit log unblock" },
  { href: "/admin/violations", label: "Bad Activities", permission: "violations:read", group: "Account Control", icon: IconFlag, keywords: "bad activities policy violations obscene blackmail threat harassment fraud fake" },

  { href: "/admin/users", label: "Users", permission: "users:read", group: "People", icon: IconUsers, keywords: "accounts suspend" },
  { href: "/admin/verification", label: "Verification", permission: "verification:read", group: "People", icon: IconBadgeCheck, keywords: "badge blue gold" },

  { href: "/admin/posts", label: "Posts", permission: "content:read", group: "Content", icon: IconPost },
  { href: "/admin/media", label: "Photos & Videos", permission: "content:read", group: "Content", icon: IconMedia, keywords: "shorts uploads" },
  { href: "/admin/stories", label: "Stories", permission: "content:read", group: "Content", icon: IconStory },
  { href: "/admin/comments", label: "Comments", permission: "comments:read", group: "Content", icon: IconComment },

  { href: "/admin/reports", label: "Reports", permission: "reports:read", group: "Safety", icon: IconFlag },
  { href: "/admin/moderation", label: "Moderation queue", permission: "moderation:read", group: "Safety", icon: IconShield },

  { href: "/admin/chat", label: "Chat Overview", permission: "chat:read", group: "Chat Control Center", icon: IconChat, keywords: "messaging dashboard" },
  { href: "/admin/chat/all", label: "All Conversations", permission: "chat:conversations:read", group: "Chat Control Center", icon: IconSearch, keywords: "message viewer search all chats history" },
  { href: "/admin/chat/accounts", label: "Chat Accounts", permission: "chat:accounts:read", group: "Chat Control Center", icon: IconChatAccounts },
  { href: "/admin/chat/conversations", label: "Conversations", permission: "chat:conversations:read", group: "Chat Control Center", icon: IconThreads, keywords: "direct dm table" },
  { href: "/admin/chat/groups", label: "Group Chats", permission: "chat:groups:read", group: "Chat Control Center", icon: IconGroup },
  { href: "/admin/chat/reports", label: "Reported Messages", permission: "chat:reports:read", group: "Chat Control Center", icon: IconMessageFlag },
  { href: "/admin/chat/moderation", label: "Message Moderation", permission: "chat:reports:read", group: "Chat Control Center", icon: IconGavel, keywords: "spam abuse links" },
  { href: "/admin/chat/restrictions", label: "Chat Restrictions", permission: "chat:restrict", group: "Chat Control Center", icon: IconLock, keywords: "mute ban rate limit" },
  { href: "/admin/chat/activity", label: "Chat Activity", permission: "chat:read", group: "Chat Control Center", icon: IconActivity, keywords: "events logs" },
  { href: "/admin/chat/settings", label: "Chat Settings", permission: "chat:settings:read", group: "Chat Control Center", icon: IconSliders },
  { href: "/admin/chat/audit", label: "Chat Audit Logs", permission: "chat:audit:read", group: "Chat Control Center", icon: IconScroll, keywords: "content access privacy" },

  { href: "/admin/notifications", label: "Notifications", permission: "notifications:read", group: "Reach", icon: IconBell, keywords: "announcement broadcast" },

  { href: "/admin/storage", label: "Storage", permission: "storage:read", group: "Infrastructure", icon: IconDatabase },
  { href: "/admin/settings", label: "Global control center", permission: "settings:read", group: "Infrastructure", icon: IconSliders, keywords: "feature flags maintenance emergency" },

  { href: "/admin/audit-logs", label: "Audit logs", permission: "audit:read", group: "Governance", icon: IconScroll },
  { href: "/admin/admins", label: "Administrators", permission: "admins:read", group: "Governance", icon: IconUserCog, keywords: "roles permissions" },
  { href: "/admin/api-integration", label: "API Integration Generator", permission: "websites:read", group: "Governance", icon: IconCode, keywords: "api keys integration prompt website" },
  { href: "/admin/api-integration/connection", label: "API Connection Status", permission: "websites:read", group: "Governance", icon: IconServer, keywords: "connected permissions not working endpoints health" },
  { href: "/admin/api-docs", label: "API contract", group: "Governance", icon: IconCode },
];

const GROUP_ORDER = ["Overview", "Account Control", "People", "Content", "Safety", "Chat Control Center", "Reach", "Infrastructure", "Governance"];

function usePermittedNav(session: AdminSessionView) {
  return useMemo(
    () => NAV.filter((item) => !item.permission || session.permissions.includes(item.permission as never)),
    [session.permissions],
  );
}

/* --------------------------- quick search ------------------------- */

function QuickSearch({ items }: { items: NavItem[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 8);
    return items
      .filter((item) => `${item.label} ${item.group} ${item.keywords ?? ""}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [query, items]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  function go(href: string) {
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  return (
    <div ref={boxRef} className="relative w-full max-w-sm">
      <div className="flex items-center gap-2 rounded-lg border border-socialx-border bg-black px-3 py-1.5 transition-colors focus-within:border-socialx-red">
        <span className="text-zinc-600"><IconSearch size={14} /></span>
        <input
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") { event.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
            if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            if (event.key === "Enter" && results[active]) go(results[active].href);
            if (event.key === "Escape") setOpen(false);
          }}
          placeholder="Jump to a section…"
          className="w-full bg-transparent text-sm text-white placeholder:text-zinc-600 focus:outline-none"
          aria-label="Search sections"
        />
        <kbd className="hidden shrink-0 rounded border border-socialx-border px-1.5 py-0.5 text-[10px] text-zinc-600 sm:block">⌘K</kbd>
      </div>
      {open ? (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-lg border border-socialx-border bg-socialx-elevated shadow-2xl animate-fade-in">
          {results.length === 0 ? (
            <p className="px-4 py-3 text-xs text-zinc-500">No section matches “{query}”.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-1">
              {results.map((item, index) => (
                <li key={item.href}>
                  <button
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(item.href)}
                    className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition ${
                      index === active ? "bg-socialx-red/10 text-white" : "text-zinc-300 hover:bg-white/[0.03]"
                    }`}
                  >
                    <span className="text-zinc-500"><item.icon size={15} /></span>
                    <span className="flex-1 truncate">{item.label}</span>
                    <span className="text-[10px] text-zinc-600">{item.group}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

/* ----------------------------- sidebar ---------------------------- */

function SidebarContent({ session, onNavigate }: { session?: AdminSessionView; onNavigate?: () => void }) {
  const contextSession = useSession();
  const resolved = session ?? contextSession;
  const pathname = usePathname();
  const items = usePermittedNav(resolved);
  const chatActive = pathname.startsWith("/admin/chat");
  const [manualChatOpen, setManualChatOpen] = useState(false);
  const chatOpen = chatActive || manualChatOpen;

  return (
    <nav className="space-y-5 px-3 py-5">
      {GROUP_ORDER.map((group) => {
        const groupItems = items.filter((item) => item.group === group);
        if (groupItems.length === 0) return null;
        const isChat = group === "Chat Control Center";
        const isAccountControl = group === "Account Control";
        const expanded = !isChat || chatOpen;
        return (
          <div key={group}>
            {isChat ? (
              <button
                onClick={() => setManualChatOpen(!chatOpen)}
                className="flex w-full items-center justify-between px-3 pb-2 pt-1 text-left"
              >
                <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-socialx-red">
                  <IconSpark size={12} />
                  {group}
                </span>
                <span className={`text-zinc-600 transition-transform duration-200 ${chatOpen ? "rotate-90" : ""}`}>
                  <IconChevron size={12} />
                </span>
              </button>
            ) : isAccountControl ? (
              <p className="flex items-center gap-2 px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-socialx-red">
                <IconShieldAlert size={12} />
                {group}
              </p>
            ) : (
              <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">{group}</p>
            )}
            {expanded ? (
              <ul className="space-y-0.5">
                {groupItems.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        className={`group flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-all duration-150 ${
                          active
                            ? "bg-socialx-red/12 font-medium text-white shadow-[inset_2px_0_0_0_var(--color-socialx-red)]"
                            : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                        }`}
                      >
                        <span className={active ? "text-socialx-red" : "text-zinc-600 group-hover:text-zinc-400"}>
                          <item.icon size={15} />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
      <div className="px-3 pt-1">
        <a
          href="/socialx-api/docs"
          target="_blank"
          className="flex items-center justify-between rounded-lg border border-socialx-border px-3 py-2 text-xs text-zinc-400 transition hover:border-socialx-red/60 hover:text-white"
        >
          SocialX API reference
          <IconExternal size={12} />
        </a>
      </div>
    </nav>
  );
}

/* ---------------------------- top bar bits ------------------------ */

function SessionClock() {
  const router = useRouter();
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const payload = await adminFetch<{ idleExpiresAt: string }>("/admin-api/auth/session");
        if (!cancelled) setMinutes(Math.max(0, Math.round((new Date(payload.idleExpiresAt).getTime() - Date.now()) / 60000)));
      } catch { /* handled globally */ }
    };
    void load();
    const timer = setInterval(load, 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);
  useEffect(() => {
    const handler = () => router.push("/admin/login?expired=1");
    window.addEventListener("sx-admin-session-expired", handler);
    return () => window.removeEventListener("sx-admin-session-expired", handler);
  }, [router]);
  if (minutes == null) return null;
  return (
    <Tooltip label="Server-side session idle expiry">
      <span className={`hidden items-center gap-1.5 text-[11px] md:inline-flex ${minutes <= 5 ? "text-socialx-red" : "text-zinc-500"}`}>
        <IconClock size={12} />
        {minutes}m
      </span>
    </Tooltip>
  );
}

function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Tooltip label="Sign out of the control center">
      <Button
        size="sm"
        variant="subtle"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try { await adminFetch("/admin-api/auth/logout", { method: "POST" }); }
          catch (error) { if (!(error instanceof AdminApiError)) setBusy(false); }
          router.push("/admin/login");
        }}
      >
        <IconLogout size={14} />
        <span className="hidden sm:inline">{busy ? "Signing out…" : "Sign out"}</span>
      </Button>
    </Tooltip>
  );
}

function PlatformBanner() {
  const [state, setState] = useState<{ maintenanceMode: boolean; emergencyLockdown: boolean; messagingEnabled: boolean } | null>(null);
  useEffect(() => {
    const load = async () => {
      try {
        const [platform, chatSettings] = await Promise.all([
          adminFetch<{ maintenanceMode: boolean; emergencyLockdown: boolean }>("/admin-api/socialx/settings"),
          adminFetch<{ messagingEnabled: boolean }>("/admin-api/socialx/chat/settings").catch(() => ({ messagingEnabled: true })),
        ]);
        setState({ ...platform, messagingEnabled: chatSettings.messagingEnabled });
      } catch {
        setState({ maintenanceMode: false, emergencyLockdown: false, messagingEnabled: true });
      }
    };
    void load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, []);
  if (!state) return null;
  const alerts: { tone: "danger" | "warning"; text: string }[] = [];
  if (state.emergencyLockdown) alerts.push({ tone: "danger", text: "Emergency lockdown ENGAGED — SocialX refuses all write operations." });
  if (state.maintenanceMode) alerts.push({ tone: "warning", text: "Maintenance mode active — SocialX write operations are blocked." });
  if (!state.messagingEnabled) alerts.push({ tone: "warning", text: "Messaging is globally disabled on SocialX." });
  if (alerts.length === 0) return null;
  return (
    <div className="space-y-px">
      {alerts.map((alert) => (
        <div
          key={alert.text}
          className={`flex items-center justify-center gap-2 px-6 py-2 text-center text-xs ${
            alert.tone === "danger" ? "bg-socialx-red/12 text-red-200" : "bg-amber-500/10 text-amber-200"
          }`}
        >
          <IconAlert size={13} />
          {alert.text}
        </div>
      ))}
    </div>
  );
}

function DayNightSwitcher() {
  const { theme, setTheme } = useTheme();
  return (
    <div
      role="group"
      aria-label="Theme switch: Day or Night"
      className="inline-flex items-center border border-socialx-border bg-socialx-panel"
    >
      <button
        type="button"
        onClick={() => setTheme("light")}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
          theme === "light"
            ? "bg-socialx-red text-white sx-on-accent"
            : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
        }`}
        title="Day mode — White background"
      >
        <IconSun size={13} />
        <span>Day</span>
      </button>
      <span className="h-5 w-px bg-socialx-border" />
      <button
        type="button"
        onClick={() => setTheme("dark")}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
          theme === "dark"
            ? "bg-socialx-red text-white sx-on-accent"
            : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
        }`}
        title="Night mode — Black background"
      >
        <IconMoon size={13} />
        <span>Night</span>
      </button>
    </div>
  );
}

function OpenAccessNotice() {
  return (
    <div className="flex items-center justify-center gap-2 border-b border-socialx-border bg-socialx-red/[0.07] px-6 py-1.5 text-center text-[11px] text-red-200/90">
      <IconLock size={12} />
      Open access mode — login disabled. Set <span className="font-mono">ADMIN_OPEN_ACCESS=false</span> to restore sign-in.
    </div>
  );
}

/* ------------------------------- shell ---------------------------- */

function Shell({ session, children }: { session: AdminSessionView; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const items = usePermittedNav(session);
  const current = items.find((item) => item.href === pathname);


  return (
    <div className="flex min-h-screen bg-black">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 overflow-y-auto border-r border-socialx-border bg-socialx-surface lg:block">
        <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-socialx-border bg-socialx-surface px-5 py-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-socialx-red text-[13px] font-bold text-white">SX</span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-tight text-white">SocialX</p>
            <p className="text-[10px] uppercase tracking-wide text-zinc-500">Super Admin</p>
          </div>
        </div>
        <SidebarContent session={session} />
      </aside>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-black/80 animate-fade-in" onClick={() => setOpen(false)} aria-label="Close navigation" />
          <aside className="absolute left-0 top-0 h-full w-[264px] overflow-y-auto border-r border-socialx-border bg-socialx-surface animate-slide-in">
            <div className="flex items-center justify-between border-b border-socialx-border px-5 py-4">
              <span className="text-sm font-semibold">Navigation</span>
              <button onClick={() => setOpen(false)} className="text-zinc-500 hover:text-white" aria-label="Close">✕</button>
            </div>
            <SidebarContent session={session} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-[2px] w-full sx-brand-bar" />
        <PlatformBanner />
        {session.openAccess ? <OpenAccessNotice /> : null}
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-socialx-border sx-header-pattern px-4 py-3 lg:px-8">
          <button
            className="border border-socialx-border bg-socialx-panel p-1.5 text-zinc-400 transition hover:border-socialx-red hover:text-white lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
          >
            <IconMenu size={16} />
          </button>

          <div className="hidden min-w-0 items-center gap-2 border border-socialx-border bg-socialx-panel px-3 py-1.5 text-xs text-zinc-500 xl:flex">
            {current ? (
              <>
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-socialx-red">{current.group}</span>
                <IconChevron size={11} />
                <span className="truncate font-medium text-zinc-200">{current.label}</span>
              </>
            ) : (
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">SocialX Control</span>
            )}
          </div>

          <div className="order-last w-full sm:order-none sm:ml-auto sm:w-auto sm:flex-1 sm:max-w-sm">
            <QuickSearch items={items} />
          </div>

          <div className="ml-auto flex items-center gap-2.5 sm:ml-0">
            <DayNightSwitcher />
            {session.openAccess ? null : <SessionClock />}
            <Tooltip label={`${session.email} · ${session.permissions.length} permissions`}>
              <span className="flex items-center gap-2 border border-socialx-border bg-socialx-panel px-2.5 py-1">
                <Avatar name={session.name || session.email} size={24} />
                <span className="hidden flex-col leading-tight md:flex">
                  <span className="max-w-[130px] truncate text-[12px] font-medium text-zinc-200">{session.name}</span>
                  <span className="text-[10px] text-zinc-500">{ROLE_LABELS[session.role]}</span>
                </span>
              </span>
            </Tooltip>
            <Badge tone={session.role === "super_admin" ? "danger" : "info"}>{ROLE_LABELS[session.role]}</Badge>
            {session.openAccess ? null : <LogoutButton />}
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 lg:px-8">
          <div className="mx-auto max-w-[1400px] animate-rise">{children}</div>
        </main>

        <footer className="border-t border-socialx-border px-4 py-4 text-[11px] leading-relaxed text-zinc-600 lg:px-8">
          SocialX Super Admin Control Center — an external application. All reads and writes are executed by the SocialX
          platform API (<span className="font-mono">/socialx-api/v1</span>) using short-lived signed assertion tokens.
          Private conversations are metadata-only by default; reported-content access requires justification and is logged.
        </footer>
      </div>
    </div>
  );
}

export function ConsoleShell({ session, children }: { session: AdminSessionView; children: ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider session={session}>
          <Shell session={session}>{children}</Shell>
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

void IconRefresh;
void IconBan;
