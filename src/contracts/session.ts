import type { AdminRole, Permission } from "./rbac";

/** Session shape exposed to the Admin Console browser bundle (no secrets). */
export type AdminSessionView = {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  permissions: Permission[];
  /** True when the console is running without a login requirement. */
  openAccess?: boolean;
};

export type SessionEnvelope = {
  admin: AdminSessionView;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
};
