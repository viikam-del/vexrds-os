import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import { listEmployees } from "@/modules/admin/service";
import { getMyAttendanceOverview } from "@/modules/attendance/service";
import { listFollowUps, listLeads, listOpportunities } from "@/modules/crm/service";
import { listCustomers } from "@/modules/customers/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FollowUpsClient } from "@/components/modules/crm/follow-ups-client";

export default async function CrmFollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "crm", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view sales follow-ups."
      />
    );
  }

  const sp = await searchParams;
  const canViewCustomers = can(auth, "customers", "view");
  const canViewOwnAttendance = can(auth, "attendance", "view_own");
  const canPunchAttendance = can(auth, "attendance", "punch");

  const [followUps, employees, customers, leads, opportunities, attendanceOverview] =
    await Promise.all([
      listFollowUps(auth),
      listEmployees(auth.company.id),
      canViewCustomers ? listCustomers(auth) : Promise.resolve([]),
      listLeads(auth),
      listOpportunities(auth),
      canViewOwnAttendance
        ? getMyAttendanceOverview(auth).catch(() => null)
        : Promise.resolve(null),
    ]);

  const followUpCustomerIds = Array.from(
    new Set(
      followUps
        .map((f) => f.customer?.id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const customerLocationMap: Record<
    string,
    { locationId: string; locationName: string; hasCoords: boolean }
  > = {};

  if (followUpCustomerIds.length > 0 && canViewCustomers) {
    const supabase = await createServerSupabaseClient();
    const { data: locRows } = await supabase
      .from("customer_locations")
      .select("id, customer_id, location_name, is_primary, lat, lng")
      .eq("company_id", auth.company.id)
      .in("customer_id", followUpCustomerIds)
      .is("deleted_at", null)
      .order("is_primary", { ascending: false });

    for (const row of (locRows ?? []) as Array<{
      id: string;
      customer_id: string;
      location_name: string;
      is_primary: boolean;
      lat: number | null;
      lng: number | null;
    }>) {
      if (!customerLocationMap[row.customer_id]) {
        customerLocationMap[row.customer_id] = {
          locationId: row.id,
          locationName: row.location_name,
          hasCoords: row.lat !== null && row.lng !== null,
        };
      }
    }
  }

  const attendanceStatus = attendanceOverview
    ? {
        status: attendanceOverview.todayDay?.check_out_at
          ? ("checked_out" as const)
          : attendanceOverview.todayDay?.check_in_at
            ? ("checked_in" as const)
            : ("not_checked_in" as const),
        checkInAt: attendanceOverview.todayDay?.check_in_at ?? null,
        checkOutAt: attendanceOverview.todayDay?.check_out_at ?? null,
        canPunch: canPunchAttendance,
      }
    : null;

  return (
    <div>
      <PageHeader
        title="Follow-ups"
        description="Pending, due-today, and overdue sales follow-ups linked to customers, leads, and deals."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Sales CRM", href: "/crm" },
          { label: "Follow-ups" },
        ]}
      />
      <FollowUpsClient
        currentEmployeeId={auth.employee.id}
        nowIso={new Date().toISOString()}
        followUps={followUps}
        employees={employees}
        customers={customers}
        leads={leads}
        opportunities={opportunities}
        canCreate={can(auth, "crm", "create")}
        canEdit={can(auth, "crm", "edit")}
        openNewOnLoad={sp.new === "1"}
        attendanceStatus={attendanceStatus}
        companyTimezone={auth.company.timezone}
        customerLocationMap={customerLocationMap}
        canPunchAttendance={canPunchAttendance}
        canPinSite={canViewCustomers && canPunchAttendance}
      />
    </div>
  );
}
