import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listAuditLogs } from "@/modules/admin/service";
import { AuditLogsClient } from "@/components/modules/admin/audit-logs-client";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";

export default async function AdminAuditLogsPage() {
  const auth = await requirePageAuthContext();
  if (!can(auth, "admin", "audit_view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="Only authorized management/admin accounts can inspect immutable audit logs."
      />
    );
  }

  const logs = await listAuditLogs(auth, { limit: 120 });

  return (
    <div>
      <PageHeader
        title="Immutable Audit Logs"
        description="Tamper-evident record of critical security, customer, role, and system mutations."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Administration" },
          { label: "Audit Logs" },
        ]}
      />

      <AuditLogsClient logs={logs} timeZone={auth.company.timezone} />
    </div>
  );
}
