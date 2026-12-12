import { redirect } from "next/navigation";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { getPredictiveAndAutomationOverview } from "@/modules/intelligence/automation";
import { PredictiveClient } from "@/components/modules/intelligence/predictive-client";

export default async function PredictiveMaintenancePage() {
  const auth = await requirePageAuthContext();
  if (
    !can(auth, "service", "view") &&
    !can(auth, "analytics", "view") &&
    !can(auth, "catalog", "view")
  ) {
    redirect("/?denied=analytics");
  }

  const overview = await getPredictiveAndAutomationOverview(auth);

  return (
    <PredictiveClient
      overview={overview}
      canCreateTicket={can(auth, "service", "create")}
    />
  );
}
