import { resolveSocialxBaseUrl } from "@/admin/config";
import { ROUTES } from "@/socialx-api/router";
import { PERMISSIONS } from "@/contracts/rbac";
import ApiIntegrationGenerator, { type GeneratorEndpoint } from "./generator";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "API Integration Generator — SocialX Admin",
};

export default function ApiIntegrationGeneratorPage() {
  const endpoints: GeneratorEndpoint[] = ROUTES.map((route) => ({
    method: route.method,
    path: route.path,
    permission: route.permission,
    mutating: route.mutating,
    summary: route.summary,
  }));

  return (
    <ApiIntegrationGenerator
      endpoints={endpoints}
      defaultBaseUrl={resolveSocialxBaseUrl()}
      permissions={[...PERMISSIONS]}
    />
  );
}
