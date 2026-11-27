import { resolveSocialxBaseUrl } from "@/admin/config";
import { PERMISSIONS } from "@/contracts/rbac";
import ConnectionMonitor from "./monitor";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "API Connection Status — SocialX Admin",
};

export default function ApiConnectionPage() {
  return <ConnectionMonitor defaultBaseUrl={resolveSocialxBaseUrl()} totalPermissions={PERMISSIONS.length} />;
}
