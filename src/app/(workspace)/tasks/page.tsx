import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees } from "@/modules/admin/service";
import { listCustomers } from "@/modules/customers/service";
import { listTasks } from "@/modules/tasks/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { TasksBoardClient } from "@/components/modules/tasks/tasks-board-client";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{
    new?: string;
    customerId?: string;
    task?: string;
  }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "tasks", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view tasks."
      />
    );
  }

  const sp = await searchParams;
  const canViewCustomers = can(auth, "customers", "view");

  const [tasks, employees, customers] = await Promise.all([
    listTasks(auth),
    listEmployees(auth.company.id),
    canViewCustomers ? listCustomers(auth) : Promise.resolve([]),
  ]);

  return (
    <div>
      <PageHeader
        title="Tasks"
        description="Universal task management linked across customers, sales, service, and internal operations."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Tasks" }]}
      />
      <TasksBoardClient
        currentEmployeeId={auth.employee.id}
        nowIso={new Date().toISOString()}
        tasks={tasks}
        employees={employees}
        customers={customers}
        canCreate={can(auth, "tasks", "create")}
        canEdit={can(auth, "tasks", "edit")}
        openNewOnLoad={sp.new === "1"}
        defaultCustomerId={sp.customerId ?? ""}
        initialTaskId={sp.task ?? ""}
      />
    </div>
  );
}
