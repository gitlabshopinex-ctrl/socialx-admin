"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { AdminSessionView } from "@/contracts/session";

const SessionContext = createContext<AdminSessionView | null>(null);

export function SessionProvider({ session, children }: { session: AdminSessionView; children: ReactNode }) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useSession(): AdminSessionView {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside the Admin Console shell");
  return session;
}

export function can(session: AdminSessionView, permission: string): boolean {
  return session.permissions.includes(permission as never);
}
