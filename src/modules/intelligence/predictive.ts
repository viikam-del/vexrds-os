import { getWarrantyStatus } from "@/modules/catalog/schemas";

export type PredictiveRiskLevel = "low" | "medium" | "elevated" | "critical";

export interface PredictiveMachineInput {
  id: string;
  machine_code: string;
  model_name: string;
  brand: string;
  serial_number: string | null;
  customer_id: string;
  customer_name: string;
  installation_date: string | null;
  warranty_end_date: string | null;
  operational_status: string;
}

export interface PredictiveTicketInput {
  id: string;
  machine_id: string | null;
  machine_serial_snapshot: string | null;
  service_category_code: string;
  status_code: string;
  priority: string;
  reported_at: string;
}

export interface PredictiveVisitInput {
  id: string;
  ticket_id: string;
  visit_status: string;
  service_end_at: string | null;
  parts_count: number;
}

export interface MachinePredictiveAssessment {
  machineId: string;
  machineCode: string;
  modelName: string;
  brand: string;
  serialNumber: string | null;
  customerId: string;
  customerName: string;
  operationalStatus: string;
  riskScore: number;
  riskLevel: PredictiveRiskLevel;
  breakdownsLast60d: number;
  totalTickets: number;
  partsReplacedCount: number;
  daysSinceLastService: number | null;
  warrantyStatus: string;
  warrantyDaysRemaining: number | null;
  reasons: string[];
  recommendedAction: string;
}

export function computePredictiveMaintenance(params: {
  machines: PredictiveMachineInput[];
  tickets: PredictiveTicketInput[];
  visits: PredictiveVisitInput[];
  now?: Date;
}): MachinePredictiveAssessment[] {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const sixtyDaysAgoMs = nowMs - 60 * 24 * 60 * 60 * 1000;

  const visitsByTicket = new Map<string, PredictiveVisitInput[]>();
  for (const v of params.visits) {
    const arr = visitsByTicket.get(v.ticket_id) ?? [];
    arr.push(v);
    visitsByTicket.set(v.ticket_id, arr);
  }

  return params.machines
    .filter((m) => m.operational_status !== "decommissioned")
    .map((machine) => {
      const normSerial = machine.serial_number?.trim().toLowerCase() ?? "";
      const normCode = machine.machine_code.trim().toLowerCase();

      const linkedTickets = params.tickets.filter((t) => {
        if (t.machine_id === machine.id) return true;
        const snap = t.machine_serial_snapshot?.trim().toLowerCase() ?? "";
        if (!snap) return false;
        return (
          (normSerial && (snap === normSerial || snap.includes(normSerial))) ||
          (normCode && (snap === normCode || snap.includes(normCode)))
        );
      });

      const breakdownsLast60d = linkedTickets.filter((t) => {
        const ts = new Date(t.reported_at).getTime();
        const cat = t.service_category_code.toLowerCase();
        const isFailure = cat === "breakdown" || cat === "repair";
        return isFailure && ts >= sixtyDaysAgoMs;
      }).length;

      const linkedVisits = linkedTickets.flatMap(
        (t) => visitsByTicket.get(t.id) ?? []
      );
      const partsReplacedCount = linkedVisits.reduce(
        (sum, v) => sum + v.parts_count,
        0
      );

      const completedDates = linkedVisits
        .filter((v) => v.visit_status === "completed" && v.service_end_at)
        .map((v) => new Date(v.service_end_at!).getTime())
        .sort((a, b) => b - a);

      const lastServiceMs =
        completedDates[0] ??
        (machine.installation_date
          ? new Date(`${machine.installation_date}T00:00:00Z`).getTime()
          : null);

      const daysSinceLastService =
        lastServiceMs !== null
          ? Math.max(0, Math.floor((nowMs - lastServiceMs) / (1000 * 60 * 60 * 24)))
          : null;

      const warranty = getWarrantyStatus(machine.warranty_end_date, now);
      const hasOpenTicket = linkedTickets.some(
        (t) => t.status_code !== "resolved" && t.status_code !== "closed"
      );

      let riskScore = 0;
      const reasons: string[] = [];

      if (machine.operational_status === "under_repair" || hasOpenTicket) {
        riskScore += 25;
        reasons.push("Active unresolved service issue on machine");
      }

      if (breakdownsLast60d >= 2) {
        riskScore += 35;
        reasons.push(`${breakdownsLast60d} breakdown/repair tickets in last 60 days`);
      } else if (breakdownsLast60d === 1) {
        riskScore += 15;
        reasons.push("1 recent breakdown/repair in last 60 days");
      }

      if (partsReplacedCount >= 3) {
        riskScore += 15;
        reasons.push(`${partsReplacedCount} spare parts replaced across visits`);
      }

      if (daysSinceLastService !== null && daysSinceLastService >= 150) {
        riskScore += 20;
        reasons.push(`${daysSinceLastService} days since last completed service/install`);
      }

      if (warranty.status === "expiring_soon") {
        riskScore += 15;
        reasons.push(`Warranty expires in ${warranty.daysRemaining} day(s)`);
      } else if (warranty.status === "expired" && linkedTickets.length > 0) {
        riskScore += 10;
        reasons.push("Out of warranty with recorded service history");
      }

      riskScore = Math.min(100, riskScore);

      let riskLevel: PredictiveRiskLevel = "low";
      if (riskScore >= 70) riskLevel = "critical";
      else if (riskScore >= 45) riskLevel = "elevated";
      else if (riskScore >= 20) riskLevel = "medium";

      let recommendedAction = "Routine monitoring — no immediate intervention needed.";
      if (breakdownsLast60d >= 2) {
        recommendedAction =
          "Schedule Head Engineer root-cause inspection and damper/printhead diagnostic.";
      } else if (daysSinceLastService !== null && daysSinceLastService >= 150) {
        recommendedAction =
          "Schedule preventive maintenance visit (capping station, belt tension, ink lines).";
      } else if (warranty.status === "expiring_soon") {
        recommendedAction =
          "Initiate AMC / warranty renewal outreach before coverage ends.";
      } else if (hasOpenTicket) {
        recommendedAction =
          "Monitor open ticket resolution and verify spare parts availability.";
      }

      return {
        machineId: machine.id,
        machineCode: machine.machine_code,
        modelName: machine.model_name,
        brand: machine.brand,
        serialNumber: machine.serial_number,
        customerId: machine.customer_id,
        customerName: machine.customer_name,
        operationalStatus: machine.operational_status,
        riskScore,
        riskLevel,
        breakdownsLast60d,
        totalTickets: linkedTickets.length,
        partsReplacedCount,
        daysSinceLastService,
        warrantyStatus: warranty.status,
        warrantyDaysRemaining: warranty.daysRemaining,
        reasons,
        recommendedAction,
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore);
}
