import type { ReactNode } from "react";

export const metadata = {
  title: "SocialX Super Admin Control Center",
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-black">{children}</div>;
}
