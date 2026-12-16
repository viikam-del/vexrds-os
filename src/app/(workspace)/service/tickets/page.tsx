import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import { listCustomers } from "@/modules/customers/service";
import { listServiceTickets } from "@/modules/service/service";
import { createServerSupabaseClient } from "@/core/db/server";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { TicketsClient } from "@/components/modules/service/tickets-client";

export default async function ServiceTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{
    new?: string;
    customerId?: string;
    ticket?: string;
  }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "service", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view service tickets."
      />
    );
  }

  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();

  const [
    tickets,
    categories,
    statuses,
    customers,
    employees,
    machinesRes,
    locationsRes,
    contactsRes,
  ] = await Promise.all([
    listServiceTickets(auth),
    listSystemConfigs(auth.company.id, "service_category"),
    listSystemConfigs(auth.company.id, "ticket_status"),
    can(auth, "customers", "view") ? listCustomers(auth) : Promise.resolve([]),
    listEmployees(auth.company.id),
    supabase
      .from("machine_instances")
      .select(
        "id, customer_id, location_id, machine_code, model_name, serial_number, warranty_end_date"
      )
      .eq("company_id", auth.company.id)
      .is("deleted_at", null),
    supabase
      .from("customer_locations")
      .select("id, customer_id, location_name, city, is_primary")
      .eq("company_id", auth.company.id)
      .is("deleted_at", null),
    supabase
      .from("customer_contacts")
      .select("id, customer_id, full_name, designation, is_primary")
      .eq("company_id", auth.company.id)
      .is("deleted_at", null),
  ]);

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        title="Service Tickets"
        description="Track installations, commissioning, breakdowns, repairs, and multi-visit resolutions."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Service", href: "/service" },
          { label: "Tickets" },
        ]}
      />
      <TicketsClient
        tickets={tickets}
        categories={categories}
        statuses={statuses}
        customers={customers}
        employees={employees}
        machines={machinesRes.data ?? []}
        locations={locationsRes.data ?? []}
        contacts={contactsRes.data ?? []}
        todayIso={todayIso}
        canCreate={can(auth, "service", "create")}
        canAssign={can(auth, "service", "assign")}
        canEdit={can(auth, "service", "edit")}
        canOverrideConflict={can(auth, "calendar", "override_conflict")}
        openNewOnLoad={sp.new === "1"}
        defaultCustomerId={sp.customerId ?? ""}
        initialTicketId={sp.ticket ?? ""}
      />
    </div>
  );
}
