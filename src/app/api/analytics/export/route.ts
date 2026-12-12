import { NextResponse, type NextRequest } from "next/server";
import { requireActionAuthContext, requirePermission } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { getManagementIntelligenceData } from "@/modules/analytics/service";

function csvCell(value: string | number | boolean | null | undefined): string {
  const s = String(value ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    requirePermission(ctx, "analytics", "export");

    const sp = request.nextUrl.searchParams;
    const preset = sp.get("preset") ?? "30d";
    const from = sp.get("from") ?? undefined;
    const to = sp.get("to") ?? undefined;
    const reportType = sp.get("report") ?? "employee_workload";

    const bundle = await getManagementIntelligenceData(ctx, { preset, from, to });
    const { report } = bundle;

    let lines: string[] = [];
    let filename = `vexrds-${reportType}-${preset}.csv`;

    if (reportType === "employee_workload") {
      lines.push(
        [
          "Employee Code",
          "Employee Name",
          "Designation",
          "Field Eligible",
          "Active Leads",
          "Active Opps",
          "Won Deals",
          "Overdue Follow-ups",
          "Open Service Tickets",
          "Scheduled Visits",
          "Completed Visits",
          "Open Tasks",
          "Overdue Tasks",
          "Upcoming Events (7d)",
          "Workload Score",
        ].join(",")
      );
      for (const row of report.employeeWorkload) {
        lines.push(
          [
            csvCell(row.employeeCode),
            csvCell(row.fullName),
            csvCell(row.designation),
            csvCell(row.isFieldEligible ? "Yes" : "No"),
            row.leadsAssigned,
            row.activeOpps,
            row.wonDeals,
            row.overdueFollowUps,
            row.openServiceTickets,
            row.scheduledVisits,
            row.completedVisits,
            row.openTasks,
            row.overdueTasks,
            row.upcomingEvents7d,
            row.loadScore,
          ].join(",")
        );
      }
    } else if (reportType === "recurring_customers") {
      lines.push(
        ["Customer Code", "Business Name", "Total Service Tickets", "Open Tickets"].join(
          ","
        )
      );
      for (const c of report.customerAnalytics.recurringIssueCustomers) {
        lines.push(
          [
            csvCell(c.customerCode),
            csvCell(c.businessName),
            c.ticketCount,
            c.openTicketCount,
          ].join(",")
        );
      }
    } else if (reportType === "service_sla") {
      lines.push(["Metric", "Value"].join(","));
      const metrics: Array<[string, string | number]> = [
        ["Open Tickets", report.service.openTickets],
        ["Pending Assignment", report.service.pendingAssignment],
        ["Today's Service Calls", report.service.todaysCalls],
        ["Overdue Tickets", report.service.overdueTickets],
        ["Waiting for Parts", report.service.waitingForParts],
        ["Escalated Tickets", report.service.escalatedTickets],
        ["Resolved Tickets", report.service.resolvedTickets],
        ["Total Visits", report.service.totalVisits],
        ["Revisit Rate (%)", report.service.revisitRatePct],
        ["Avg Assignment Time (min)", report.service.avgAssignmentMinutes],
        ["Avg First Response Time (min)", report.service.avgResponseMinutes],
        ["Avg Service Duration (min)", report.service.avgServiceDurationMinutes],
        ["Avg Resolution Time (hrs)", report.service.avgResolutionHours],
      ];
      lines = lines.concat(
        metrics.map(([k, v]) => [csvCell(k), csvCell(v)].join(","))
      );
    } else {
      filename = `vexrds-executive-summary-${preset}.csv`;
      lines.push(["Area", "Metric", "Value"].join(","));
      const rows: Array<[string, string, string | number]> = [
        ["Sales", "Total Leads", report.crm.totalLeads],
        ["Sales", "Active Opportunities", report.crm.activeOpportunities],
        ["Sales", `Pipeline Value (${bundle.currency})`, report.crm.pipelineValue],
        ["Sales", "Won Opportunities", report.crm.wonCount],
        ["Sales", `Won Value (${bundle.currency})`, report.crm.wonValue],
        ["Sales", "Conversion Rate (%)", report.crm.conversionRatePct],
        ["Sales", "Overdue Follow-ups", report.crm.overdueFollowUps],
        ["Service", "Open Tickets", report.service.openTickets],
        ["Service", "Pending Assignment", report.service.pendingAssignment],
        ["Service", "Resolved Tickets", report.service.resolvedTickets],
        ["Service", "Revisit Rate (%)", report.service.revisitRatePct],
        ["Service", "Avg Resolution (hrs)", report.service.avgResolutionHours],
        ["Calendar", "Today's Appointments", report.calendarAnalytics.todaysAppointments],
        ["Calendar", "Upcoming 7d Meetings", report.calendarAnalytics.upcoming7DaysMeetings],
        ["Calendar", "Pending Invite Confirmations", report.calendarAnalytics.pendingConfirmations],
        ["Calendar", "Conflict Overrides", report.calendarAnalytics.conflictOverridesCount],
        ["Customers", "New Customers in Range", report.customerAnalytics.newCustomersInRange],
        ["Customers", "Active Customers", report.customerAnalytics.activeCustomersCount],
        ["Customers", "Customers with Open Tickets", report.customerAnalytics.customersWithOpenTickets],
      ];
      lines = lines.concat(
        rows.map(([a, m, v]) => [csvCell(a), csvCell(m), csvCell(v)].join(","))
      );
    }

    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    const errRes = toActionError(err);
    const status =
      errRes.code === "UNAUTHORIZED"
        ? 401
        : errRes.code === "FORBIDDEN"
          ? 403
          : 500;
    return NextResponse.json({ error: errRes.error }, { status });
  }
}
