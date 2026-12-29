import { NextResponse, type NextRequest } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import {
  httpStatusForErrorCode,
  PermissionError,
  toActionError,
} from "@/core/errors/app-error";
import { listMachines } from "@/modules/catalog/service";
import {
  buildMachineExportCsv,
  buildMachineExportJson,
  buildMachineExportPdf,
  buildMachineExportXlsx,
  resolveSelectedMachineFields,
} from "@/modules/catalog/machine-reports";
import type { MachineExportFormat } from "@/modules/catalog/machine-report-fields";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const canExport =
      hasPermission(ctx.permissions, "catalog", "export") ||
      hasPermission(ctx.permissions, "service", "export");
    if (!canExport) {
      throw new PermissionError("catalog", "export");
    }

    const sp = request.nextUrl.searchParams;
    const rawFormat = (sp.get("format") ?? "xlsx").toLowerCase();
    const format: MachineExportFormat =
      rawFormat === "csv" || rawFormat === "pdf" || rawFormat === "json"
        ? rawFormat
        : "xlsx";

    const rawFields = sp.get("fields");
    const fields = resolveSelectedMachineFields(
      rawFields
        ? rawFields
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : null
    );

    const machines = await listMachines(ctx, {
      customerId: sp.get("customerId") || undefined,
      productId: sp.get("productId") || undefined,
      machineId: sp.get("machineId") || undefined,
      status: sp.get("status") && sp.get("status") !== "all" ? sp.get("status")! : undefined,
      query: sp.get("q") || undefined,
    });

    const stamp = new Date().toISOString().slice(0, 10);
    const baseName =
      machines.length === 1 && sp.get("machineId")
        ? `${machines[0].machine_code}-installation-report`
        : `machine-installation-reports-${stamp}`;

    if (format === "csv") {
      const csv = buildMachineExportCsv(machines, fields);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.csv"`,
        },
      });
    }

    if (format === "json") {
      const json = buildMachineExportJson(machines, fields);
      return new NextResponse(json, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.json"`,
        },
      });
    }

    if (format === "pdf") {
      const pdfBytes = await buildMachineExportPdf(
        machines,
        fields,
        ctx.company.name
      );
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${baseName}.pdf"`,
        },
      });
    }

    const xlsxBytes = buildMachineExportXlsx(machines, fields);
    return new NextResponse(new Uint8Array(xlsxBytes), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
      },
    });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: httpStatusForErrorCode(errRes.code) }
    );
  }
}
