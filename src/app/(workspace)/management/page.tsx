import { redirect } from "next/navigation";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { getManagementIntelligenceData } from "@/modules/analytics/service";
import { ManagementDashboardClient } from "@/components/modules/analytics/management-dashboard-client";

export default async function ManagementIntelligencePage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string; tab?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "analytics", "view")) {
    redirect("/?denied=analytics");
  }

  const sp = await searchParams;
  const preset = sp.preset ?? "30d";
  const bundle = await getManagementIntelligenceData(auth, {
    preset,
    from: sp.from,
    to: sp.to,
  });

  return (
    <ManagementDashboardClient
      bundle={bundle}
      canExport={can(auth, "analytics", "export")}
      canApprove={can(auth, "admin", "approve")}
      initialTab={sp.tab ?? "overview"}
      initialFrom={sp.from ?? ""}
      initialTo={sp.to ?? ""}
    />
  );
}
