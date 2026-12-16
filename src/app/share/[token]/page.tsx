import { notFound } from "next/navigation";
import { CheckCircle2, Clock, Wrench } from "lucide-react";
import { createServerSupabaseClient } from "@/core/db/server";
import { formatDate } from "@/lib/utils";
import { PrintReportButton } from "./print-button";
import { CustomerSignOffForm } from "./signoff-form";

interface SharedServiceReportPayload {
  companyName: string;
  companyPhone: string | null;
  companyEmail: string | null;
  ticketNumber: string;
  serviceCategory: string;
  status: string;
  reportedAt: string;
  problemDescription: string;
  customerName: string;
  machineLabel: string;
  serialNumber: string;
  engineerName: string;
  visitNumber: number;
  visitStatus: string;
  scheduledStartAt: string | null;
  serviceEndAt: string | null;
  diagnosis: string | null;
  technicalFindings: string | null;
  workPerformed: string | null;
  customerAcknowledgedBy: string | null;
  customerConfirmed: boolean;
  customerFeedback?: string | null;
  customerRating?: number | null;
  customerSignatureDataUrl: string | null;
  reportNumber: string | null;
  recommendations: string | null;
  partsUsed: Array<{ part_name: string; part_number: string; quantity: number }>;
  expiresAt: string;
}

export default async function SharedCustomerReportPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.rpc("get_shared_service_report", {
    p_token: token,
  });

  if (!data) {
    notFound();
  }

  const report = data as unknown as SharedServiceReportPayload;

  return (
    <div className="min-h-screen bg-canvas px-4 py-8 text-text-primary">
      <div className="mx-auto max-w-3xl space-y-6 rounded-xl border border-border-default bg-surface p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-default pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-accent">
              Customer Service Portal
            </p>
            <h1 className="mt-1 text-xl font-semibold text-text-primary">
              {report.companyName}
            </h1>
            <p className="mt-0.5 text-xs text-text-secondary">
              {[report.companyPhone, report.companyEmail]
                .filter(Boolean)
                .join(" · ") || "Industrial Printing Machinery & Technical Support"}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <PrintReportButton />
            <span className="font-mono text-xs text-text-muted">
              {report.reportNumber
                ? `${report.reportNumber} · `
                : ""}
              {report.ticketNumber} · Visit #{report.visitNumber}
            </span>
          </div>
        </div>

        <div className="grid gap-4 rounded-lg border border-border-default bg-canvas p-4 text-xs sm:grid-cols-2">
          <div>
            <p className="text-text-muted">Customer</p>
            <p className="mt-0.5 text-sm font-semibold">{report.customerName}</p>
          </div>
          <div>
            <p className="text-text-muted">Service Category &amp; Status</p>
            <p className="mt-0.5 font-semibold capitalize">
              {report.serviceCategory.replace(/_/g, " ")} ·{" "}
              <span className="text-brand-accent">
                {report.visitStatus.replace(/_/g, " ")}
              </span>
            </p>
          </div>
          <div>
            <p className="text-text-muted">Equipment / Model</p>
            <p className="mt-0.5 font-medium">
              {report.machineLabel} (SN: {report.serialNumber})
            </p>
          </div>
          <div>
            <p className="text-text-muted">Assigned Engineer</p>
            <p className="mt-0.5 font-medium">{report.engineerName}</p>
          </div>
        </div>

        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-border-default p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <Wrench className="h-4 w-4 text-brand-accent" />
              Service Summary
            </h2>
            <dl className="mt-3 space-y-2.5">
              <div>
                <dt className="font-medium text-text-muted">Reported Issue</dt>
                <dd className="mt-0.5 whitespace-pre-wrap text-text-primary">
                  {report.problemDescription}
                </dd>
              </div>
              {report.diagnosis ? (
                <div>
                  <dt className="font-medium text-text-muted">Diagnosis</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-text-primary">
                    {report.diagnosis}
                  </dd>
                </div>
              ) : null}
              {report.technicalFindings ? (
                <div>
                  <dt className="font-medium text-text-muted">
                    Technical Findings
                  </dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-text-primary">
                    {report.technicalFindings}
                  </dd>
                </div>
              ) : null}
              {report.workPerformed ? (
                <div>
                  <dt className="font-medium text-text-muted">Work Performed</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-text-primary">
                    {report.workPerformed}
                  </dd>
                </div>
              ) : null}
              {report.recommendations ? (
                <div>
                  <dt className="font-medium text-text-muted">
                    Engineer Recommendations
                  </dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-text-primary">
                    {report.recommendations}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="rounded-lg border border-border-default p-4">
            <h2 className="text-sm font-semibold">
              Spare Parts &amp; Consumables Replaced ({report.partsUsed.length})
            </h2>
            {report.partsUsed.length === 0 ? (
              <p className="mt-2 text-text-muted">
                No replacement parts logged for this visit.
              </p>
            ) : (
              <div className="mt-2.5 space-y-1.5">
                {report.partsUsed.map((part, idx) => (
                  <div
                    key={`${part.part_name}-${idx}`}
                    className="flex items-center justify-between rounded bg-canvas px-3 py-2"
                  >
                    <span>
                      {part.part_name}
                      {part.part_number ? ` (${part.part_number})` : ""}
                    </span>
                    <span className="font-mono font-semibold">
                      Qty {part.quantity}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border-default bg-canvas p-4">
            <div>
              <p className="flex items-center gap-1.5 font-semibold text-text-primary">
                {report.customerConfirmed ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Customer Acknowledgement Recorded
                  </>
                ) : (
                  <>
                    <Clock className="h-4 w-4 text-amber-600" />
                    Awaiting Customer Sign-off
                  </>
                )}
              </p>
              <p className="mt-0.5 text-text-secondary">
                Representative: {report.customerAcknowledgedBy || "Pending"}
                {report.customerRating ? ` · Rating: ${report.customerRating}/5` : ""}
              </p>
              {report.customerFeedback ? (
                <p className="mt-1 text-text-muted">
                  Feedback: &ldquo;{report.customerFeedback}&rdquo;
                </p>
              ) : null}
            </div>
            {report.customerSignatureDataUrl?.startsWith("data:image/png") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={report.customerSignatureDataUrl}
                alt="Customer signature"
                className="h-16 rounded border border-border-default bg-white px-2 py-1"
              />
            ) : null}
          </div>

          {!report.customerConfirmed ? <CustomerSignOffForm token={token} /> : null}
        </div>

        <p className="text-center text-[11px] text-text-muted">
          Secure read-only report link valid until{" "}
          {formatDate(report.expiresAt)}.
        </p>
      </div>
    </div>
  );
}
