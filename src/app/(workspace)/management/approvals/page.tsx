import { can, requirePageAuthContext } from "@/core/auth/context";
import { listApprovalRequests } from "@/modules/approvals/service";
import { ApprovalsClient } from "@/components/modules/approvals/approvals-client";

export default async function ApprovalsPage() {
  const auth = await requirePageAuthContext();
  const requests = await listApprovalRequests(auth);

  return (
    <ApprovalsClient
      requests={requests}
      currentEmployeeId={auth.employee.id}
      canApprove={can(auth, "admin", "approve")}
    />
  );
}
