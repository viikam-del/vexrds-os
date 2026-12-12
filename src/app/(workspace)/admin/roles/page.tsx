import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listRolesAndMatrix } from "@/modules/admin/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { RolesMatrixClient } from "@/components/modules/admin/roles-matrix-client";

export default async function AdminRolesPage() {
  const auth = await requirePageAuthContext();
  if (!can(auth, "admin", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view roles and permissions."
      />
    );
  }

  const matrix = await listRolesAndMatrix(auth);

  return (
    <div>
      <PageHeader
        title="Roles & Permissions Matrix"
        description="Configure module-level and action-level access across company roles."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Administration" },
          { label: "Roles & Permissions" },
        ]}
      />
      <RolesMatrixClient
        roles={matrix.roles}
        permissions={matrix.permissions}
        canEdit={can(auth, "admin", "edit")}
        canCreate={can(auth, "admin", "create")}
      />
    </div>
  );
}
