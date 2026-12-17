import { can, requirePageAuthContext } from "@/core/auth/context";
import {
  listEmployeePermissionOverridesMap,
  listEmployees,
  listRolesAndMatrix,
} from "@/modules/admin/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Shield } from "lucide-react";
import { EmployeesDirectoryClient } from "@/components/modules/admin/employees-directory-client";

export default async function AdminEmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; invite?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "admin", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view the employee administration directory."
      />
    );
  }

  const sp = await searchParams;
  const [employees, matrix, overridesByEmployee] = await Promise.all([
    listEmployees(auth.company.id, { includeInactive: true, search: sp.q }),
    listRolesAndMatrix(auth),
    listEmployeePermissionOverridesMap(auth),
  ]);

  return (
    <div>
      <PageHeader
        title="Employee Directory"
        description="Manage staff accounts, multi-role assignments, and cross-functional capabilities."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Administration" },
          { label: "Employees" },
        ]}
      />
      <EmployeesDirectoryClient
        employees={employees}
        roles={matrix.roles}
        permissions={matrix.permissions}
        capabilities={matrix.capabilities}
        overridesByEmployee={overridesByEmployee}
        canCreate={can(auth, "admin", "create")}
        canEdit={can(auth, "admin", "edit")}
        initialSearch={sp.q ?? ""}
        openInviteOnLoad={sp.invite === "1"}
      />
    </div>
  );
}
