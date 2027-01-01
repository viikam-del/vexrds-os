import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import { getMyAttendanceOverview } from "@/modules/attendance/service";
import { listCalendarEvents } from "@/modules/calendar/service";
import { listProducts } from "@/modules/catalog/service";
import {
  listEngineerVisits,
  listServiceTickets,
} from "@/modules/service/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { EngineerWorkspaceClient } from "@/components/modules/service/engineer-workspace-client";

export default async function EngineerWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ visit?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "service", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to access the Engineer Workspace."
      />
    );
  }

  const sp = await searchParams;
  const now = new Date();
  const rangeStart = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  const rangeEnd = new Date(now.getTime() + 14 * 24 * 3600 * 1000).toISOString();
  const supabase = await createServerSupabaseClient();

  const [visits, tickets, events, allProducts, compatRes, attendanceOverview] =
    await Promise.all([
      listEngineerVisits(auth, {
        engineerId: auth.employee.id,
        includeCompleted: true,
      }),
      listServiceTickets(auth, { engineerId: auth.employee.id }),
      can(auth, "calendar", "view")
        ? listCalendarEvents(auth, {
            rangeStart,
            rangeEnd,
            employeeId: auth.employee.id,
          })
        : Promise.resolve([]),
      listProducts(auth, {}),
      supabase
        .from("product_compatibility")
        .select("machine_product_id, compatible_product_id")
        .eq("company_id", auth.company.id),
      can(auth, "attendance", "view_own")
        ? getMyAttendanceOverview(auth)
        : Promise.resolve(null),
    ]);

  const locationIds = Array.from(
    new Set(
      visits
        .map((v) => v.ticket?.location?.id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const locationCoordsMap: Record<
    string,
    { lat: number | null; lng: number | null }
  > = {};
  if (locationIds.length > 0 && can(auth, "customers", "view")) {
    const { data: locRows } = await supabase
      .from("customer_locations")
      .select("id, lat, lng")
      .eq("company_id", auth.company.id)
      .in("id", locationIds);
    for (const row of locRows ?? []) {
      locationCoordsMap[row.id] = {
        lat: row.lat != null ? Number(row.lat) : null,
        lng: row.lng != null ? Number(row.lng) : null,
      };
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
        canPunch: can(auth, "attendance", "punch"),
      }
    : null;

  const catalogParts = allProducts.filter((p) =>
    ["spare_part", "consumable", "accessory"].includes(p.product_type)
  );
  const compatMap: Record<string, string[]> = {};
  for (const row of compatRes.data ?? []) {
    const arr = compatMap[row.machine_product_id] ?? [];
    arr.push(row.compatible_product_id);
    compatMap[row.machine_product_id] = arr;
  }

  return (
    <div>
      <PageHeader
        title="Engineer Field Workspace"
        description="Touch-friendly schedule, visit progression, diagnosis, parts used, photos, and PDF service reports."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Service", href: "/service" },
          { label: "My Day" },
        ]}
      />
      <EngineerWorkspaceClient
        visits={visits}
        tickets={tickets}
        events={events}
        catalogParts={catalogParts}
        compatMap={compatMap}
        initialVisitId={sp.visit ?? ""}
        attendanceStatus={attendanceStatus}
        companyTimezone={auth.company.timezone}
        locationCoordsMap={locationCoordsMap}
        canPinSite={
          can(auth, "customers", "view") && can(auth, "attendance", "punch")
        }
      />
    </div>
  );
}
