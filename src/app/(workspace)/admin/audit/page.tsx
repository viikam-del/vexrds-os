import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listAuditLogs } from "@/modules/admin/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";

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

      <div className="overflow-hidden rounded-lg border border-border-default bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border-default bg-subtle/70 text-xs font-medium text-text-secondary">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Changes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default">
              {logs.map((log) => (
                <tr key={log.id} className="align-top hover:bg-canvas/70">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-text-secondary">
                    {formatDateTime(log.created_at, auth.company.timezone)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-medium text-text-primary">
                      {log.actor?.full_name ?? "System"}
                    </p>
                    <p className="text-[11px] text-text-muted">
                      {log.actor?.email ?? "—"}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone="slate" className="font-mono">
                      {log.action}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-text-secondary">
                    <span className="font-medium text-text-primary">
                      {log.entity_type}
                    </span>
                    {log.entity_id ? (
                      <p className="font-mono text-[11px] text-text-muted">
                        {log.entity_id.slice(0, 8)}...
                      </p>
                    ) : null}
                  </td>
                  <td className="max-w-md px-4 py-3 font-mono text-[11px] text-text-secondary">
                    <pre className="whitespace-pre-wrap break-all">
                      {JSON.stringify(log.new_values ?? {}, null, 0)}
                    </pre>
                  </td>
                </tr>
              ))}
              {logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-12 text-center text-xs text-text-muted"
                  >
                    No audit records logged yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
