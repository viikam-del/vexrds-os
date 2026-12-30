"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  Clock,
  FileText,
  MessageSquarePlus,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import type { AttachmentRow, SystemConfigRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { ProductListItem } from "@/modules/catalog/service";
import type { SalesQuoteView } from "@/modules/crm/quotes-service";
import { calculateQuoteTotals } from "@/modules/crm/schemas";
import type {
  InteractionView,
  LeadView,
  OpportunityView,
} from "@/modules/crm/service";
import type { CustomerListItem } from "@/modules/customers/service";
import {
  createFollowUpAction,
  createOpportunityAction,
  createSalesQuoteAction,
  logInteractionAction,
  moveOpportunityStageAction,
  updateOpportunityAction,
  updateSalesQuoteStatusAction,
  wonDealHandoffAction,
} from "@/modules/crm/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormChipGroup,
  FormField,
  FormFooter,
  FormSection,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { EventModal } from "@/components/modules/calendar/event-modal";
import { QuickFollowUpDialog } from "@/components/modules/crm/quick-followup-dialog";
import { DEAL_NEXT_ACTION_CHIPS } from "@/lib/form-presets";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { useSyncedState } from "@/lib/use-synced-state";

interface Props {
  currentEmployeeId: string;
  currency: string;
  opportunities: OpportunityView[];
  leads?: LeadView[];
  stages: SystemConfigRow[];
  eventCategories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  machineProducts: ProductListItem[];
  catalogProducts: ProductListItem[];
  canCreate: boolean;
  canEdit: boolean;
  canSchedule: boolean;
  canOverrideConflict: boolean;
  canCreateHandoff: boolean;
  initialOppId?: string;
  openNewOnLoad?: boolean;
  defaultCustomerId?: string;
}

export function PipelineClient({
  currentEmployeeId,
  currency,
  opportunities,
  leads = [],
  stages,
  eventCategories,
  employees,
  customers,
  machineProducts,
  catalogProducts,
  canCreate,
  canEdit,
  canSchedule,
  canOverrideConflict,
  canCreateHandoff,
  initialOppId = "",
  openNewOnLoad = false,
  defaultCustomerId = "",
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [oppRows, setOppRows] = useSyncedState(opportunities);

  const [search, setSearch] = React.useState("");
  const [ownerFilter, setOwnerFilter] = React.useState("all");
  const [mobileStage, setMobileStage] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);
  const [selectedOpp, setSelectedOpp] =
    React.useState<OpportunityView | null>(
      () => opportunities.find((o) => o.id === initialOppId) ?? null
    );
  const [initialDetailTab, setInitialDetailTab] = React.useState<
    "deal" | "quotes" | "activity" | "handoff"
  >("deal");
  const [scheduleOpp, setScheduleOpp] =
    React.useState<OpportunityView | null>(null);
  const [followOpp, setFollowOpp] =
    React.useState<OpportunityView | null>(null);
  const [editingNextOppId, setEditingNextOppId] = React.useState<string | null>(
    null
  );
  const [editingNextText, setEditingNextText] = React.useState("");
  const [stagePrompt, setStagePrompt] = React.useState<{
    opp: OpportunityView;
    stageCode: string;
    stageLabel: string;
  } | null>(null);
  const [lostTarget, setLostTarget] = React.useState<{
    opp: OpportunityView;
    stageCode: string;
  } | null>(null);
  const [draggedOppId, setDraggedOppId] = React.useState<string | null>(null);
  const [stageError, setStageError] = React.useState<string | null>(null);
  const [optimisticOpportunities, addOptimisticStageMove] = React.useOptimistic(
    oppRows,
    (
      state: OpportunityView[],
      update: { id: string; stageCode: string; nextAction?: string }
    ): OpportunityView[] =>
      state.map((o) =>
        o.id === update.id
          ? {
              ...o,
              stage_code: update.stageCode,
              ...(update.nextAction !== undefined
                ? { next_action: update.nextAction }
                : {}),
            }
          : o
      )
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return optimisticOpportunities.filter((opp) => {
      if (ownerFilter !== "all" && opp.owner_id !== ownerFilter) return false;
      if (!q) return true;
      return (
        opp.title.toLowerCase().includes(q) ||
        opp.opportunity_code.toLowerCase().includes(q) ||
        (opp.customer?.business_name ?? "").toLowerCase().includes(q) ||
        (opp.lead?.business_name ?? "").toLowerCase().includes(q) ||
        (opp.lead?.lead_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [optimisticOpportunities, search, ownerFilter]);

  function openOppDetail(
    opp: OpportunityView,
    tab: "deal" | "quotes" | "activity" | "handoff" = "deal"
  ) {
    setInitialDetailTab(tab);
    setSelectedOpp(opp);
  }

  function handleQuickSaveNextAction(opp: OpportunityView) {
    const next = editingNextText.trim();
    if (!next) return;
    setEditingNextOppId(null);
    React.startTransition(async () => {
      addOptimisticStageMove({
        id: opp.id,
        stageCode: opp.stage_code,
        nextAction: next,
      });
      const res = await moveOpportunityStageAction({
        opportunityId: opp.id,
        stageCode: opp.stage_code,
        nextAction: next,
      });
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Could not update Next Action",
          description: res.error,
        });
        return;
      }
      toast({
        tone: "success",
        title: "Next Action updated",
        description: next,
      });
      router.refresh();
    });
  }

  function handleStageMove(opp: OpportunityView, nextStageCode: string) {
    if (opp.stage_code === nextStageCode) return;
    setStageError(null);
    if (nextStageCode === "lost") {
      setLostTarget({ opp, stageCode: nextStageCode });
      return;
    }

    const stageLabel =
      stages.find((s) => s.code === nextStageCode)?.label ?? nextStageCode;

    setOppRows((prev) =>
      prev.map((o) => (o.id === opp.id ? { ...o, stage_code: nextStageCode } : o))
    );

    React.startTransition(async () => {
      addOptimisticStageMove({ id: opp.id, stageCode: nextStageCode });
      const res = await moveOpportunityStageAction({
        opportunityId: opp.id,
        stageCode: nextStageCode,
      });
      if (!res.ok) {
        setOppRows((prev) =>
          prev.map((o) => (o.id === opp.id ? { ...o, stage_code: opp.stage_code } : o))
        );
        setStageError(res.error);
        toast({
          tone: "error",
          title: "Could not move deal",
          description: res.error,
        });
        return;
      }
      toast({
        tone: "success",
        title: `Moved to ${stageLabel}`,
        description: opp.title,
      });
      if (
        nextStageCode === "meeting_scheduled" ||
        nextStageCode === "product_demo" ||
        nextStageCode === "product_demonstration" ||
        nextStageCode === "negotiation" ||
        nextStageCode === "won"
      ) {
        setStagePrompt({
          opp: { ...opp, stage_code: nextStageCode },
          stageCode: nextStageCode,
          stageLabel,
        });
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {stageError ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          <span>{stageError}</span>
          <button
            type="button"
            onClick={() => setStageError(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {stagePrompt ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
          <div>
            <span className="font-semibold">{stagePrompt.opp.title}</span> moved
            to <span className="font-semibold">{stagePrompt.stageLabel}</span>
            {stagePrompt.stageCode === "won"
              ? " — customer promoted cleanly."
              : " — trigger the next step directly:"}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(stagePrompt.stageCode === "meeting_scheduled" ||
              stagePrompt.stageCode === "product_demo" ||
              stagePrompt.stageCode === "product_demonstration") &&
            canSchedule ? (
              <Button
                size="sm"
                variant="accent"
                onClick={() => {
                  setScheduleOpp(stagePrompt.opp);
                  setStagePrompt(null);
                }}
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                {stagePrompt.stageCode === "product_demo" ||
                stagePrompt.stageCode === "product_demonstration"
                  ? "Book Demo on Calendar"
                  : "Schedule Meeting on Calendar"}
              </Button>
            ) : null}
            {stagePrompt.stageCode === "negotiation" ? (
              <Button
                size="sm"
                variant="accent"
                onClick={() => {
                  openOppDetail(stagePrompt.opp, "quotes");
                  setStagePrompt(null);
                }}
              >
                <FileText className="h-3.5 w-3.5" />
                Prepare Quotation
              </Button>
            ) : null}
            {stagePrompt.stageCode === "won" && canCreateHandoff ? (
              <Button
                size="sm"
                variant="accent"
                onClick={() => {
                  openOppDetail(stagePrompt.opp, "handoff");
                  setStagePrompt(null);
                }}
              >
                <Printer className="h-3.5 w-3.5" />
                Register Machine &amp; Schedule Install
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStagePrompt(null)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search deals or customers..."
              className="pl-8"
            />
          </div>
          <Select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="w-full sm:w-48"
          >
            <option value="all">All Owners</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.full_name}
              </option>
            ))}
          </Select>
        </div>

        {canCreate ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Opportunity
          </Button>
        ) : null}
      </div>

      {/* Mobile Stage Quick-Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileStage("all")}
          className={`min-h-11 shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
            mobileStage === "all"
              ? "border-brand-accent bg-brand-accent text-white"
              : "border-border-default bg-surface text-text-secondary hover:text-text-primary"
          }`}
        >
          All Stages ({filtered.length})
        </button>
        {stages.map((stage) => {
          const count = filtered.filter(
            (o) => o.stage_code === stage.code
          ).length;
          return (
            <button
              key={stage.id}
              type="button"
              onClick={() => setMobileStage(stage.code)}
              className={`min-h-11 shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                mobileStage === stage.code
                  ? "border-brand-accent bg-brand-accent text-white"
                  : "border-border-default bg-surface text-text-secondary hover:text-text-primary"
              }`}
            >
              {stage.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Horizontal Kanban Board (touch swipe snap on mobile) */}
      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-4">
        {stages.map((stage) => {
          const cards = filtered.filter((o) => o.stage_code === stage.code);
          const stageSum = cards.reduce(
            (sum, c) => sum + Number(c.estimated_value || 0),
            0
          );
          const hiddenOnMobile =
            mobileStage !== "all" && mobileStage !== stage.code;

          return (
            <div
              key={stage.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = draggedOppId || e.dataTransfer.getData("text/plain");
                if (!id) return;
                const opp = oppRows.find((o) => o.id === id);
                setDraggedOppId(null);
                if (opp) handleStageMove(opp, stage.code);
              }}
              className={`${
                hiddenOnMobile ? "hidden lg:flex" : "flex"
              } ${
                mobileStage !== "all" ? "w-full" : "w-[84vw]"
              } shrink-0 snap-start flex-col rounded-lg border border-border-default bg-subtle/60 sm:w-72`}
            >
              <div className="border-b border-border-default bg-surface px-3.5 py-2.5 rounded-t-lg">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-text-primary">
                    {stage.label}
                  </span>
                  <Badge tone="slate">{cards.length}</Badge>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                  {formatCurrency(stageSum, currency)}
                </p>
              </div>

              <div className="flex-1 space-y-2.5 p-2.5 min-h-[260px]">
                {cards.map((opp) => {
                  const priorityDot =
                    opp.priority === "urgent"
                      ? "bg-red-500"
                      : opp.priority === "high"
                        ? "bg-amber-500"
                        : opp.priority === "low"
                          ? "bg-slate-400"
                          : "bg-blue-500";
                  const canManageOpp =
                    canEdit || opp.owner_id === currentEmployeeId;
                  const isEditingNext = editingNextOppId === opp.id;

                  return (
                    <div
                      key={opp.id}
                      role="button"
                      tabIndex={0}
                      draggable={canManageOpp}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", opp.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDraggedOppId(opp.id);
                      }}
                      onClick={() => openOppDetail(opp, "deal")}
                      onKeyDown={(e) => {
                        if (
                          e.target === e.currentTarget &&
                          (e.key === "Enter" || e.key === " ")
                        ) {
                          e.preventDefault();
                          openOppDetail(opp, "deal");
                        }
                      }}
                      className="rounded-md border border-border-default bg-surface p-3 text-xs shadow-2xs transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-1.5">
                          <span
                            title={`Priority: ${opp.priority}`}
                            className={`mt-1 h-2 w-2 shrink-0 rounded-full ${priorityDot}`}
                          />
                          <p className="font-semibold text-text-primary leading-snug">
                            {opp.title}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-text-muted shrink-0">
                          {formatCurrency(opp.estimated_value, currency)}
                        </span>
                      </div>
                      {opp.customer ? (
                        <p className="mt-1 truncate text-text-secondary">
                          {opp.customer.business_name}
                        </p>
                      ) : opp.lead ? (
                        <p className="mt-1 truncate text-text-secondary">
                          {opp.lead.business_name || opp.lead.lead_name}{" "}
                          <span className="text-[11px] text-amber-700 dark:text-amber-300">
                            · Lead
                          </span>
                        </p>
                      ) : null}

                      {isEditingNext ? (
                        <div
                          className="mt-2 flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Input
                            value={editingNextText}
                            onChange={(e) => setEditingNextText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleQuickSaveNextAction(opp);
                              } else if (e.key === "Escape") {
                                setEditingNextOppId(null);
                              }
                            }}
                            placeholder="Next action..."
                            className="h-8 flex-1 text-[11px]"
                            autoFocus
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="accent"
                            className="h-8 px-2 text-[11px]"
                            onClick={() => handleQuickSaveNextAction(opp)}
                          >
                            Save
                          </Button>
                        </div>
                      ) : opp.next_action ? (
                        <div className="mt-2 flex items-start justify-between gap-1 rounded bg-canvas px-2 py-1 text-[11px] text-text-secondary">
                          <span className="min-w-0 flex-1 break-words">
                            Next: {opp.next_action}
                          </span>
                          {canManageOpp ? (
                            <button
                              type="button"
                              title="Edit next action inline"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingNextOppId(opp.id);
                                setEditingNextText(opp.next_action ?? "");
                              }}
                              className="shrink-0 rounded p-0.5 text-text-muted hover:text-text-primary cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-text-muted">
                        <span className="truncate">{opp.owner?.full_name}</span>
                        <span className="shrink-0 font-mono">
                          {opp.opportunity_code}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-text-muted">
                        <span className="capitalize">
                          {opp.priority} priority
                        </span>
                        <span className="font-mono tabular-nums">
                          {opp.expected_close_date
                            ? `Close ${opp.expected_close_date}`
                            : opp.updated_at.slice(0, 10)}
                        </span>
                      </div>

                      {canManageOpp ? (
                        <div
                          className="mt-2 flex flex-wrap items-center gap-1 border-t border-border-default pt-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {canSchedule ? (
                            <button
                              type="button"
                              onClick={() => setScheduleOpp(opp)}
                              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded border border-border-default bg-canvas px-2 py-1 text-xs font-medium text-text-secondary hover:bg-subtle hover:text-text-primary sm:min-h-8 sm:text-[11px] cursor-pointer"
                            >
                              <CalendarPlus className="h-3 w-3" />
                              Meet
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setFollowOpp(opp)}
                            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded border border-border-default bg-canvas px-2 py-1 text-xs font-medium text-text-secondary hover:bg-subtle hover:text-text-primary sm:min-h-8 sm:text-[11px] cursor-pointer"
                          >
                            <Clock className="h-3 w-3" />
                            Remind
                          </button>
                          <button
                            type="button"
                            onClick={() => openOppDetail(opp, "quotes")}
                            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded border border-border-default bg-canvas px-2 py-1 text-xs font-medium text-text-secondary hover:bg-subtle hover:text-text-primary sm:min-h-8 sm:text-[11px] cursor-pointer"
                          >
                            <FileText className="h-3 w-3" />
                            Quote
                          </button>
                        </div>
                      ) : null}

                      {canManageOpp ? (
                        <div
                          className="mt-2 border-t border-border-default pt-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            aria-label={`Move stage for ${opp.title}`}
                            value={opp.stage_code}
                            onChange={(e) => handleStageMove(opp, e.target.value)}
                            className="min-h-11 w-full rounded-md border border-border-default bg-canvas px-2 py-1 text-base font-medium text-text-primary focus:border-brand-accent focus:outline-none sm:min-h-8 sm:h-8 sm:text-xs"
                          >
                            {stages.map((st) => (
                              <option key={st.id} value={st.code}>
                                Stage: {st.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <CreateOpportunityDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        currentEmployeeId={currentEmployeeId}
        currency={currency}
        stages={stages}
        employees={employees}
        customers={customers}
        leads={leads}
        defaultCustomerId={defaultCustomerId}
        onSaved={() => {
          setCreateOpen(false);
          router.refresh();
        }}
      />

      {selectedOpp ? (
        <OpportunityDetailDialog
          key={`${selectedOpp.id}-${initialDetailTab}`}
          opp={selectedOpp}
          initialTab={initialDetailTab}
          currentEmployeeId={currentEmployeeId}
          currency={currency}
          stages={stages}
          eventCategories={eventCategories}
          employees={employees}
          customers={customers}
          machineProducts={machineProducts}
          catalogProducts={catalogProducts}
          canEdit={canEdit || selectedOpp.owner_id === currentEmployeeId}
          canSchedule={canSchedule}
          canOverrideConflict={canOverrideConflict}
          canCreateHandoff={canCreateHandoff}
          onClose={() => setSelectedOpp(null)}
          onRequestLost={(opp) => {
            setSelectedOpp(null);
            setLostTarget({ opp, stageCode: "lost" });
          }}
          onSaved={(updatedFields) => {
            const targetId = selectedOpp.id;
            setSelectedOpp(null);
            if (updatedFields) {
              setOppRows((prev) =>
                prev.map((row) =>
                  row.id === targetId ? { ...row, ...updatedFields } : row
                )
              );
            }
            React.startTransition(() => router.refresh());
          }}
        />
      ) : null}

      {scheduleOpp ? (
        <EventModal
          open
          onClose={() => setScheduleOpp(null)}
          onSaved={async (saved) => {
            const target = scheduleOpp;
            setScheduleOpp(null);
            if (saved) {
              const formattedWhen = new Date(saved.startAt).toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
              });
              const demoStageCode =
                stages.find(
                  (s) =>
                    s.code === "product_demo" || s.code === "product_demonstration"
                )?.code ?? "product_demo";
              const autoStage =
                target.stage_code === "new_lead" ||
                target.stage_code === "contacted" ||
                target.stage_code === "interested"
                  ? saved.categoryCode === "product_demo"
                    ? demoStageCode
                    : "meeting_scheduled"
                  : target.stage_code;
              const nextActionText = `${saved.title} scheduled · ${formattedWhen}`;

              setOppRows((prev) =>
                prev.map((o) =>
                  o.id === target.id
                    ? { ...o, stage_code: autoStage, next_action: nextActionText }
                    : o
                )
              );
              await moveOpportunityStageAction({
                opportunityId: target.id,
                stageCode: autoStage,
                nextAction: nextActionText,
              });
              toast({
                tone: "success",
                title: "Booked on Central Calendar",
                description: `Next Action updated: ${nextActionText}`,
              });
            }
            React.startTransition(() => router.refresh());
          }}
          currentEmployeeId={currentEmployeeId}
          categories={eventCategories}
          employees={employees}
          customers={customers}
          canOverrideConflict={canOverrideConflict}
          defaultCustomerId={scheduleOpp.customer_id ?? ""}
          defaultOpportunityId={scheduleOpp.id}
          defaultTitle={`${
            scheduleOpp.customer?.business_name ??
            scheduleOpp.lead?.business_name ??
            scheduleOpp.lead?.lead_name ??
            scheduleOpp.title
          } — ${
            scheduleOpp.stage_code === "product_demo" ||
            scheduleOpp.stage_code === "product_demonstration"
              ? "Product Demo"
              : "Sales Meeting"
          }`}
          defaultCategoryCode={
            scheduleOpp.stage_code === "product_demo" ||
            scheduleOpp.stage_code === "product_demonstration"
              ? "product_demo"
              : "sales_meeting"
          }
          defaultModuleSource="crm"
        />
      ) : null}

      {followOpp ? (
        <QuickFollowUpDialog
          dialogTitle={`Follow-up · ${followOpp.opportunity_code}`}
          defaultTitle={`Follow up on ${followOpp.title}`}
          customerId={followOpp.customer_id}
          leadId={followOpp.lead_id}
          opportunityId={followOpp.id}
          assignedTo={followOpp.owner_id || currentEmployeeId}
          priority={followOpp.priority}
          onClose={() => setFollowOpp(null)}
          onSaved={() => {
            setFollowOpp(null);
            toast({
              tone: "success",
              title: "Follow-up scheduled",
              description: "Added to Central Calendar & Follow-ups",
            });
            router.refresh();
          }}
        />
      ) : null}

      {lostTarget ? (
        <LostReasonDialog
          opp={lostTarget.opp}
          onClose={() => setLostTarget(null)}
          onSaved={() => {
            setLostTarget(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function CreateOpportunityDialog({
  open,
  onClose,
  currentEmployeeId,
  currency,
  stages,
  employees,
  customers,
  leads,
  defaultCustomerId = "",
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  currentEmployeeId: string;
  currency: string;
  stages: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  leads: LeadView[];
  defaultCustomerId?: string;
  onSaved: () => void;
}) {
  const [title, setTitle] = React.useState("");
  const [customerId, setCustomerId] = React.useState(defaultCustomerId);
  const [leadId, setLeadId] = React.useState("");
  const [stageCode, setStageCode] = React.useState(
    stages[0]?.code ?? "new_lead"
  );
  const [estimatedValue, setEstimatedValue] = React.useState("0");
  const [ownerId, setOwnerId] = React.useState(currentEmployeeId);
  const [nextAction, setNextAction] = React.useState("");
  const [priority, setPriority] = React.useState<
    "low" | "medium" | "high" | "urgent"
  >("medium");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createOpportunityAction({
      title,
      customerId: customerId || null,
      leadId: leadId || null,
      stageCode,
      estimatedValue: Number(estimatedValue || 0),
      currency,
      probability: 25,
      priority,
      ownerId,
      supportingEmployeeIds: [],
      nextAction,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setTitle("");
    setLeadId("");
    setNextAction("");
    onSaved();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New Sales Opportunity"
      description="Track a deal against a Lead or an existing Customer — Leads auto-promote to Customers only when Won."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Deal & Prospect">
          <FormChipGroup
            label="Deal Scope Presets"
            items={[
              { label: "New Machine Deal", value: "Machine Supply & Installation — " },
              { label: "Annual Ink / Media", value: "Annual Ink & Consumables Contract — " },
              { label: "AMC Contract", value: "Annual Maintenance Contract — " },
              { label: "Spare Parts / Heads", value: "Printhead & Spare Parts Order — " },
            ]}
            onSelect={(prefix) =>
              setTitle((prev) =>
                prev.startsWith(prefix) ? prev : `${prefix}${prev}`
              )
            }
          />
          <FormField label="Opportunity Title" required>
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., UV Hybrid 2513 Installation Deal — ColorCraft"
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Active Lead (optional)">
              <Select
                value={leadId}
                onChange={(e) => {
                  const id = e.target.value;
                  setLeadId(id);
                  if (id) {
                    setCustomerId("");
                    const found = leads.find((l) => l.id === id);
                    if (found) {
                      if (!title.trim()) {
                        setTitle(
                          found.product_interest
                            ? `${found.business_name || found.lead_name} — ${found.product_interest}`
                            : found.lead_name
                        );
                      }
                      if (
                        estimatedValue === "0" &&
                        found.estimated_value &&
                        found.estimated_value > 0
                      ) {
                        setEstimatedValue(String(found.estimated_value));
                      }
                    }
                  }
                }}
              >
                <option value="">No lead linked</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.business_name || l.lead_name} ({l.lead_code})
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Existing Customer (optional)">
              <Select
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  if (e.target.value) setLeadId("");
                }}
              >
                <option value="">Not a customer yet (Lead / Prospect)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Pipeline Stage" required>
              <Select
                value={stageCode}
                onChange={(e) => setStageCode(e.target.value)}
              >
                {stages
                  .filter((s) => s.code !== "lost")
                  .map((s) => (
                    <option key={s.id} value={s.code}>
                      {s.label}
                    </option>
                  ))}
              </Select>
            </FormField>
            <FormField label={`Estimated Value (${currency})`}>
              <Input
                type="number"
                min="0"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
              />
            </FormField>
            <FormField label="Priority">
              <Select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as "low" | "medium" | "high" | "urgent")
                }
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
          </div>
        </FormSection>

        <FormSection title="2. Ownership & Next Action">
          <FormField label="Accountable Owner" required>
            <Select
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormChipGroup
            label="Quick Next Action"
            items={DEAL_NEXT_ACTION_CHIPS}
            selectedValue={nextAction}
            onSelect={setNextAction}
          />
          <FormField label="Required Next Action" required>
            <Input
              required
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder="e.g., Send formal quote / schedule live demo"
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          savingLabel="Creating..."
          submitLabel="Create Opportunity"
        />
      </form>
    </Dialog>
  );
}

function OpportunityDetailDialog({
  opp,
  initialTab = "deal",
  currentEmployeeId,
  currency,
  stages,
  eventCategories,
  employees,
  customers,
  machineProducts,
  catalogProducts,
  canEdit,
  canSchedule,
  canOverrideConflict,
  canCreateHandoff,
  onClose,
  onRequestLost,
  onSaved,
}: {
  opp: OpportunityView;
  initialTab?: "deal" | "quotes" | "activity" | "handoff";
  currentEmployeeId: string;
  currency: string;
  stages: SystemConfigRow[];
  eventCategories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  machineProducts: ProductListItem[];
  catalogProducts: ProductListItem[];
  canEdit: boolean;
  canSchedule: boolean;
  canOverrideConflict: boolean;
  canCreateHandoff: boolean;
  onClose: () => void;
  onRequestLost: (opp: OpportunityView) => void;
  onSaved: (updated?: Partial<OpportunityView>) => void;
}) {
  const [stageCode, setStageCode] = React.useState(opp.stage_code);
  const [estimatedValue, setEstimatedValue] = React.useState(
    String(opp.estimated_value)
  );
  const [ownerId, setOwnerId] = React.useState(opp.owner_id);
  const [nextAction, setNextAction] = React.useState(opp.next_action ?? "");
  const [noFurtherReason, setNoFurtherReason] = React.useState(
    opp.no_further_action_reason ?? ""
  );
  const [supporterIds, setSupporterIds] = React.useState<string[]>(
    opp.supporters
      .map((s) => s.employee?.id)
      .filter(Boolean) as string[]
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [handoffOpen, setHandoffOpen] = React.useState(initialTab === "handoff");
  const [handoffProductId, setHandoffProductId] = React.useState(
    machineProducts[0]?.id ?? ""
  );
  const [handoffModel, setHandoffModel] = React.useState(
    machineProducts[0]?.model || machineProducts[0]?.name || ""
  );
  const [handoffBrand, setHandoffBrand] = React.useState(
    machineProducts[0]?.brand || ""
  );
  const [handoffSerial, setHandoffSerial] = React.useState("");
  const [handoffWarrantyMonths, setHandoffWarrantyMonths] = React.useState("12");
  const [handoffNotes, setHandoffNotes] = React.useState("");
  const [handoffSaving, setHandoffSaving] = React.useState(false);
  const [handoffDone, setHandoffDone] = React.useState<{
    machineId: string;
    machineCode: string;
    ticketId: string;
    ticketNumber: string;
  } | null>(null);

  const router = useRouter();
  const { toast } = useToast();
  const [detailTab, setDetailTab] = React.useState<
    "deal" | "quotes" | "activity" | "handoff"
  >(initialTab);
  const [scheduleOpen, setScheduleOpen] = React.useState(false);
  const [interactions, setInteractions] = React.useState<InteractionView[]>([]);
  const [attachments, setAttachments] = React.useState<
    Array<AttachmentRow & { signedUrl: string | null }>
  >([]);
  const [quotes, setQuotes] = React.useState<SalesQuoteView[]>([]);
  const [recordsLoading, setRecordsLoading] = React.useState(true);
  const [recordsError, setRecordsError] = React.useState<string | null>(null);
  const [quoteOpen, setQuoteOpen] = React.useState(initialTab === "quotes");
  const [quoteTitle, setQuoteTitle] = React.useState(`${opp.title} — Proforma`);
  const [quoteValidUntil, setQuoteValidUntil] = React.useState("");
  const [quoteTaxRate, setQuoteTaxRate] = React.useState("18");
  const [quoteTerms, setQuoteTerms] = React.useState(
    "Prices exclude site civil/electrical work. 50% advance with PO, balance before dispatch. Standard 1-year warranty applies."
  );
  const [quoteSyncValue, setQuoteSyncValue] = React.useState(true);
  const [quoteSaving, setQuoteSaving] = React.useState(false);
  const [quoteItems, setQuoteItems] = React.useState<
    Array<{
      productId: string;
      itemName: string;
      skuSnapshot: string;
      description: string;
      quantity: string;
      unitPrice: string;
      discountPct: string;
    }>
  >(() => [
    {
      productId: "",
      itemName: "",
      skuSnapshot: "",
      description: "",
      quantity: "1",
      unitPrice: "0",
      discountPct: "0",
    },
  ]);

  const [intType, setIntType] = React.useState<
    "call" | "meeting" | "visit" | "demo" | "discussion" | "note"
  >("call");
  const [intSummary, setIntSummary] = React.useState("");
  const [followTitle, setFollowTitle] = React.useState("");
  const [followDue, setFollowDue] = React.useState("");

  React.useEffect(() => {
    let active = true;
    fetch(`/api/crm/records?entityType=opportunity&entityId=${opp.id}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        setInteractions(data.interactions ?? []);
        setAttachments(data.attachments ?? []);
        setQuotes(data.quotes ?? []);
        setRecordsError(null);
      })
      .catch((err) => {
        if (!active) return;
        setRecordsError(
          err instanceof Error
            ? err.message
            : "Could not load deal activity and quotations."
        );
      })
      .finally(() => {
        if (active) setRecordsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [opp.id]);

  const hasUnsavedChanges =
    stageCode !== opp.stage_code ||
    estimatedValue !== String(opp.estimated_value) ||
    ownerId !== opp.owner_id ||
    nextAction !== (opp.next_action ?? "") ||
    noFurtherReason !== (opp.no_further_action_reason ?? "") ||
    supporterIds.join(",") !==
      opp.supporters
        .map((s) => s.employee?.id)
        .filter(Boolean)
        .join(",") ||
    Boolean(intSummary.trim()) ||
    Boolean(followTitle.trim()) ||
    quoteOpen ||
    handoffOpen;

  const liveQuoteTotals = React.useMemo(
    () =>
      calculateQuoteTotals(
        quoteItems.map((i) => ({
          quantity: Math.max(0, Number(i.quantity || 0)),
          unitPrice: Math.max(0, Number(i.unitPrice || 0)),
          discountPct: Math.max(0, Number(i.discountPct || 0)),
        })),
        Math.max(0, Number(quoteTaxRate || 0))
      ),
    [quoteItems, quoteTaxRate]
  );

  async function refreshOppRecords() {
    const fresh = await fetch(
      `/api/crm/records?entityType=opportunity&entityId=${opp.id}`
    );
    if (!fresh.ok) {
      setRecordsError(`HTTP ${fresh.status}`);
      return;
    }
    const d = await fresh.json();
    setInteractions(d.interactions ?? []);
    setAttachments(d.attachments ?? []);
    setQuotes(d.quotes ?? []);
    setRecordsError(null);
  }

  async function handleCreateQuote(e: React.FormEvent) {
    e.preventDefault();
    setQuoteSaving(true);
    setError(null);
    const res = await createSalesQuoteAction({
      opportunityId: opp.id,
      title: quoteTitle,
      validUntil: quoteValidUntil,
      taxRate: Number(quoteTaxRate || 0),
      termsNotes: quoteTerms,
      syncOpportunityValue: quoteSyncValue,
      items: quoteItems.map((item) => ({
        productId: item.productId || null,
        itemName: item.itemName,
        skuSnapshot: item.skuSnapshot,
        description: item.description,
        quantity: Number(item.quantity || 1),
        unitPrice: Number(item.unitPrice || 0),
        discountPct: Number(item.discountPct || 0),
      })),
    });
    setQuoteSaving(false);
    if (!res.ok) {
      setError(res.error);
      toast({ title: res.error, tone: "error" });
      return;
    }
    toast({ title: `Quotation ${res.data.quote_number} created.`, tone: "success" });
    if (quoteSyncValue && res.data.total_amount > 0) {
      setEstimatedValue(String(res.data.total_amount));
    }
    setQuoteOpen(false);
    await refreshOppRecords();
    router.refresh();
  }

  async function handleQuoteStatus(
    quoteId: string,
    status: "draft" | "sent" | "accepted" | "rejected" | "expired"
  ) {
    const res = await updateSalesQuoteStatusAction({ quoteId, status });
    if (!res.ok) {
      toast({ title: res.error, tone: "error" });
      return;
    }
    toast({ title: `Quotation marked as ${status}.`, tone: "success" });
    await refreshOppRecords();
    router.refresh();
  }

  async function handleSave() {
    if (stageCode === "lost" && !opp.lost_reason) {
      onRequestLost(opp);
      return;
    }
    setSaving(true);
    setError(null);
    const res = await updateOpportunityAction(opp.id, {
      title: opp.title,
      customerId: opp.customer_id,
      leadId: opp.lead_id,
      stageCode,
      estimatedValue: Number(estimatedValue || 0),
      currency,
      probability: opp.probability,
      priority: opp.priority,
      ownerId,
      supportingEmployeeIds: supporterIds,
      nextAction,
      noFurtherActionReason: noFurtherReason,
      lostReason: opp.lost_reason ?? "",
      notes: opp.notes ?? "",
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast({ title: "Opportunity updated.", tone: "success" });
    onSaved({
      stage_code: stageCode,
      estimated_value: Number(estimatedValue || 0),
      owner_id: ownerId,
      next_action: nextAction || null,
      no_further_action_reason: noFurtherReason || null,
    });
  }

  async function handleLogInteraction(e: React.FormEvent) {
    e.preventDefault();
    if (!intSummary.trim()) return;
    const res = await logInteractionAction({
      opportunityId: opp.id,
      customerId: opp.customer_id,
      leadId: opp.lead_id,
      interactionType: intType,
      summary: intSummary,
    });
    if (!res.ok) {
      toast({ title: res.error, tone: "error" });
      return;
    }
    setIntSummary("");
    toast({ title: "Interaction logged.", tone: "success" });
    await refreshOppRecords();
    router.refresh();
  }

  async function handleAddFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!followTitle.trim() || !followDue) return;
    const res = await createFollowUpAction({
      title: followTitle,
      opportunityId: opp.id,
      customerId: opp.customer_id,
      assignedTo: ownerId,
      dueAt: new Date(followDue).toISOString(),
      priority: opp.priority,
    });
    if (!res.ok) {
      toast({ title: res.error, tone: "error" });
      return;
    }
    setFollowTitle("");
    setFollowDue("");
    toast({ title: "Follow-up scheduled.", tone: "success" });
    router.refresh();
  }

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        hasUnsavedChanges={hasUnsavedChanges}
        title={opp.title}
        description={`${opp.opportunity_code}${
          opp.customer ? ` · ${opp.customer.business_name}` : ""
        }`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          {error ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          ) : null}

          {recordsError ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
              Could not load quotations &amp; history ({recordsError}).
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {opp.customer ? (
              <Link
                href={`/customers/${opp.customer.id}`}
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                Open Customer 360 →
              </Link>
            ) : opp.lead ? (
              <Link
                href={`/crm/leads?lead=${opp.lead.id}`}
                className="text-xs font-medium text-amber-700 hover:underline dark:text-amber-300"
              >
                Lead: {opp.lead.business_name || opp.lead.lead_name} (auto-converts when Won) →
              </Link>
            ) : (
              <span className="text-xs text-text-muted">
                Prospect deal (not yet converted to Customer)
              </span>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {canCreateHandoff &&
              (opp.customer_id || opp.lead_id) &&
              stageCode === "won" ? (
                <Button
                  size="sm"
                  variant="accent"
                  onClick={() => {
                    setDetailTab("handoff");
                    setHandoffOpen((v) => !v);
                  }}
                >
                  <Printer className="h-3.5 w-3.5" />
                  {handoffOpen
                    ? "Close Handoff"
                    : "Register Machine & Schedule Install"}
                </Button>
              ) : null}
              {canSchedule ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setScheduleOpen(true)}
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Schedule Meeting / Demo
                </Button>
              ) : null}
            </div>
          </div>

          <Tabs
            activeTab={detailTab}
            onChange={(id) =>
              setDetailTab(id as "deal" | "quotes" | "activity" | "handoff")
            }
            items={[
              { id: "deal", label: "Deal & Stage" },
              {
                id: "quotes",
                label: "Quotations",
                count: recordsLoading ? undefined : quotes.length,
              },
              {
                id: "activity",
                label: "Activity & Follow-ups",
                count: recordsLoading ? undefined : interactions.length,
              },
              {
                id: "handoff",
                label: "Handoff & Files",
                count: recordsLoading ? undefined : attachments.length,
              },
            ]}
          />

          {detailTab === "handoff" ? (
            <div className="space-y-4">
              {handoffDone ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <p className="font-semibold">
                    Machine Registered &amp; Installation Ticket Created!
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-3">
                    <Link
                      href={`/machines/${handoffDone.machineId}`}
                      className="font-medium text-emerald-800 underline dark:text-emerald-300"
                    >
                      View Machine {handoffDone.machineCode} →
                    </Link>
                    <Link
                      href={`/service/tickets?ticket=${handoffDone.ticketId}`}
                      className="font-medium text-emerald-800 underline dark:text-emerald-300"
                    >
                      Dispatch Ticket {handoffDone.ticketNumber} →
                    </Link>
                  </div>
                </div>
              ) : null}

              {handoffOpen ? (
                <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/40">
                  <p className="font-semibold text-text-primary">
                    Sales → Engineering Installation Handoff
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {machineProducts.length > 0 ? (
                      <div>
                        <label className="mb-1 block font-medium">
                          Catalog Machine Model
                        </label>
                        <Select
                          value={handoffProductId}
                          onChange={(e) => {
                            const pid = e.target.value;
                            setHandoffProductId(pid);
                            const found = machineProducts.find((p) => p.id === pid);
                            if (found) {
                              setHandoffModel(found.model || found.name);
                              setHandoffBrand(found.brand || "");
                            }
                          }}
                        >
                          <option value="">Custom machine model...</option>
                          {machineProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.sku})
                            </option>
                          ))}
                        </Select>
                      </div>
                    ) : null}
                    <div>
                      <label className="mb-1 block font-medium">
                        Model Name *
                      </label>
                      <Input
                        value={handoffModel}
                        onChange={(e) => setHandoffModel(e.target.value)}
                        placeholder="e.g., Roland TrueVIS VG3-640"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">
                        Serial Number (optional)
                      </label>
                      <Input
                        value={handoffSerial}
                        onChange={(e) => setHandoffSerial(e.target.value)}
                        placeholder="e.g., RVG3-2026-8841"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">
                        Warranty Duration (months)
                      </label>
                      <Input
                        type="number"
                        min="0"
                        max="60"
                        value={handoffWarrantyMonths}
                        onChange={(e) => setHandoffWarrantyMonths(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">
                      Site / Installation Readiness Notes
                    </label>
                    <Input
                      value={handoffNotes}
                      onChange={(e) => setHandoffNotes(e.target.value)}
                      placeholder="Power supply verified, operator training included..."
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setHandoffOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="accent"
                      disabled={handoffSaving || !handoffModel.trim()}
                      onClick={async () => {
                        setHandoffSaving(true);
                        setError(null);
                        const res = await wonDealHandoffAction({
                          opportunityId: opp.id,
                          productId: handoffProductId || null,
                          brand: handoffBrand,
                          modelName: handoffModel,
                          serialNumber: handoffSerial,
                          warrantyMonths: Number(handoffWarrantyMonths || 12),
                          installationNotes: handoffNotes,
                        });
                        setHandoffSaving(false);
                        if (!res.ok) {
                          setError(res.error);
                          return;
                        }
                        setHandoffDone(res.data);
                        setHandoffOpen(false);
                        toast({
                          title: `Machine ${res.data.machineCode} & Ticket ${res.data.ticketNumber} created.`,
                          tone: "success",
                        });
                        router.refresh();
                      }}
                    >
                      {handoffSaving
                        ? "Creating Handoff..."
                        : "Confirm Register & Create Ticket"}
                    </Button>
                  </div>
                </div>
              ) : canCreateHandoff && opp.customer_id && stageCode === "won" && !handoffDone ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/40 px-3 py-2.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/30">
                  <span className="text-text-secondary">
                    Deal marked Won. Register the customer&apos;s machine and auto-dispatch an installation ticket.
                  </span>
                  <Button
                    size="sm"
                    variant="accent"
                    onClick={() => setHandoffOpen(true)}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Register Machine
                  </Button>
                </div>
              ) : null}

              <AttachmentsPanel
                entityType="opportunity"
                entityId={opp.id}
                attachments={attachments}
                canUpload={canEdit}
              />
            </div>
          ) : null}

          {detailTab === "deal" ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Stage</label>
                  <Select
                    value={stageCode}
                    disabled={!canEdit}
                    onChange={(e) => setStageCode(e.target.value)}
                  >
                    {stages.map((s) => (
                      <option key={s.id} value={s.code}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Accountable Owner
                  </label>
                  <Select
                    value={ownerId}
                    disabled={!canEdit}
                    onChange={(e) => setOwnerId(e.target.value)}
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.full_name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Value ({currency})
                  </label>
                  <Input
                    type="number"
                    disabled={!canEdit}
                    value={estimatedValue}
                    onChange={(e) => setEstimatedValue(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Next Action
                  </label>
                  <Input
                    disabled={!canEdit}
                    value={nextAction}
                    onChange={(e) => setNextAction(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">
                    Or Documented Reason If No Further Action Required
                  </label>
                  <Input
                    disabled={!canEdit}
                    value={noFurtherReason}
                    onChange={(e) => setNoFurtherReason(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  Supporting Employees
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {employees
                    .filter((e) => e.id !== ownerId)
                    .map((emp) => {
                      const selected = supporterIds.includes(emp.id);
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          disabled={!canEdit}
                          onClick={() =>
                            setSupporterIds((prev) =>
                              prev.includes(emp.id)
                                ? prev.filter((x) => x !== emp.id)
                                : [...prev, emp.id]
                            )
                          }
                          className={`rounded-full border px-2.5 py-1 text-xs cursor-pointer ${
                            selected
                              ? "border-brand-accent bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                              : "border-border-default text-text-secondary hover:bg-subtle"
                          }`}
                        >
                          {emp.full_name}
                        </button>
                      );
                    })}
                </div>
              </div>

              {canEdit ? (
                <div className="flex justify-end">
                  <Button size="sm" onClick={handleSave} disabled={saving}>
                    {saving ? "Saving..." : "Save Opportunity"}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {detailTab === "quotes" ? (
            <div className="space-y-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-text-primary">
                  Quotations &amp; Proforma Invoices ({quotes.length})
                </h3>
                {canEdit ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setQuoteOpen((v) => !v)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {quoteOpen ? "Close Builder" : "New Quotation"}
                  </Button>
                ) : null}
              </div>

              {quoteOpen ? (
                <form
                  onSubmit={handleCreateQuote}
                  className="mb-3 space-y-3 rounded-lg border border-border-default bg-subtle p-3 text-xs"
                >
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block font-medium">Quote Title</label>
                      <Input
                        required
                        value={quoteTitle}
                        onChange={(e) => setQuoteTitle(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium">Valid Until</label>
                      <Input
                        type="date"
                        value={quoteValidUntil}
                        onChange={(e) => setQuoteValidUntil(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-text-primary">
                        Line Items
                      </span>
                      <button
                        type="button"
                        className="cursor-pointer font-medium text-brand-accent hover:underline"
                        onClick={() =>
                          setQuoteItems((prev) => [
                            ...prev,
                            {
                              productId: "",
                              itemName: "",
                              skuSnapshot: "",
                              description: "",
                              quantity: "1",
                              unitPrice: "0",
                              discountPct: "0",
                            },
                          ])
                        }
                      >
                        + Add Line
                      </button>
                    </div>

                    {quoteItems.map((row, idx) => {
                      const selectedProduct = row.productId
                        ? catalogProducts.find((p) => p.id === row.productId)
                        : undefined;
                      const rowUnit = selectedProduct?.unit_of_measure || "pcs";
                      return (
                        <div
                          key={idx}
                          className="space-y-2 rounded-md border border-border-default bg-surface p-2.5"
                        >
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Select
                              value={row.productId}
                              onChange={(e) => {
                                const pid = e.target.value;
                                const found = catalogProducts.find((p) => p.id === pid);
                                setQuoteItems((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          productId: pid,
                                          itemName: found ? found.name : item.itemName,
                                          skuSnapshot: found ? found.sku : "",
                                          unitPrice: found
                                            ? String(found.unit_price)
                                            : item.unitPrice,
                                        }
                                      : item
                                  )
                                );
                              }}
                            >
                              <option value="">Custom item or select product...</option>
                              {catalogProducts.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.sku}) —{" "}
                                  {formatCurrency(p.unit_price, currency)}
                                </option>
                              ))}
                            </Select>
                            <Input
                              required
                              placeholder="Item name"
                              value={row.itemName}
                              onChange={(e) =>
                                setQuoteItems((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, itemName: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                            <div>
                              <label className="mb-0.5 block text-[11px] text-text-muted">
                                Qty ({rowUnit})
                              </label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0.01"
                                required
                                value={row.quantity}
                                onChange={(e) =>
                                  setQuoteItems((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, quantity: e.target.value }
                                        : item
                                    )
                                  )
                                }
                              />
                            </div>
                            <div>
                              <label className="mb-0.5 block text-[11px] text-text-muted">
                                Rate ({currency})
                              </label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                required
                                value={row.unitPrice}
                                onChange={(e) =>
                                  setQuoteItems((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, unitPrice: e.target.value }
                                        : item
                                    )
                                  )
                                }
                              />
                            </div>
                            <div>
                              <label className="mb-0.5 block text-[11px] text-text-muted">
                                Disc %
                              </label>
                              <Input
                                type="number"
                                step="0.1"
                                min="0"
                                max="100"
                                value={row.discountPct}
                                onChange={(e) =>
                                  setQuoteItems((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, discountPct: e.target.value }
                                        : item
                                    )
                                  )
                                }
                              />
                            </div>
                            <div className="col-span-3 flex items-end justify-between sm:col-span-1">
                              <span className="font-semibold text-text-primary">
                                {formatCurrency(
                                  liveQuoteTotals.lineTotals[idx] ?? 0,
                                  currency
                                )}
                              </span>
                              {quoteItems.length > 1 ? (
                                <button
                                  type="button"
                                  aria-label="Remove quote line"
                                  className="cursor-pointer rounded p-1 text-text-muted hover:text-red-600"
                                  onClick={() =>
                                    setQuoteItems((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-medium">GST / Tax %</label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={quoteTaxRate}
                      onChange={(e) => setQuoteTaxRate(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-col justify-end rounded-md border border-border-default bg-surface px-3 py-2">
                    <div className="flex justify-between text-[11px] text-text-secondary">
                      <span>Subtotal</span>
                      <span>
                        {formatCurrency(liveQuoteTotals.subtotal, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-text-secondary">
                      <span>Tax ({quoteTaxRate || 0}%)</span>
                      <span>
                        {formatCurrency(liveQuoteTotals.taxAmount, currency)}
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between border-t border-border-default pt-1 font-semibold text-text-primary">
                      <span>Grand Total</span>
                      <span>
                        {formatCurrency(liveQuoteTotals.totalAmount, currency)}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-medium">
                    Terms &amp; Notes
                  </label>
                  <Textarea
                    rows={2}
                    value={quoteTerms}
                    onChange={(e) => setQuoteTerms(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11px] text-text-secondary">
                    <input
                      type="checkbox"
                      checked={quoteSyncValue}
                      onChange={(e) => setQuoteSyncValue(e.target.checked)}
                    />
                    Sync deal estimated value with Quote Grand Total
                  </label>
                  <Button type="submit" size="sm" disabled={quoteSaving}>
                    {quoteSaving ? "Creating Quote..." : "Generate Quotation"}
                  </Button>
                </div>
              </form>
            ) : null}

            {quotes.length === 0 ? (
              <p className="text-xs text-text-muted">
                No formal quotations prepared yet.
              </p>
            ) : (
              <div className="space-y-2">
                {quotes.map((q) => {
                  const whatsappText = encodeURIComponent(
                    `Hello, please find our quotation ${q.quote_number} (${q.title}) totaling ${formatCurrency(q.total_amount, q.currency)} (incl. ${q.tax_rate}% GST).${q.valid_until ? ` Valid until ${q.valid_until}.` : ""}`
                  );
                  return (
                    <div
                      key={q.id}
                      className="rounded-md border border-border-default px-3 py-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-text-primary">
                              {q.quote_number}
                            </span>
                            <Badge
                              tone={
                                q.status === "accepted"
                                  ? "emerald"
                                  : q.status === "sent"
                                    ? "blue"
                                    : q.status === "rejected"
                                      ? "rose"
                                      : "slate"
                              }
                              className="capitalize"
                            >
                              {q.status}
                            </Badge>
                          </div>
                          <p className="mt-0.5 truncate font-medium text-text-primary">
                            {q.title}
                          </p>
                          <p className="text-[11px] text-text-muted">
                            {q.items.length} item(s) · Total{" "}
                            {formatCurrency(q.total_amount, q.currency)}
                            {q.valid_until ? ` · Valid till ${q.valid_until}` : ""}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={`/api/crm/quotes/${q.id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-border-default bg-surface px-2 py-1 text-[11px] font-medium text-text-primary hover:bg-subtle"
                          >
                            <FileText className="h-3 w-3" />
                            PDF
                          </a>
                          <a
                            href={`https://wa.me/?text=${whatsappText}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950/80"
                          >
                            WhatsApp
                          </a>
                          {canEdit && q.status === "draft" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => handleQuoteStatus(q.id, "sent")}
                            >
                              Mark Sent
                            </Button>
                          ) : null}
                          {canEdit &&
                          (q.status === "sent" || q.status === "draft") ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="accent"
                              onClick={() =>
                                handleQuoteStatus(q.id, "accepted")
                              }
                            >
                              Accept
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          ) : null}

          {detailTab === "activity" ? (
            <div className="space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-semibold text-text-primary">
                  Sales Interactions ({interactions.length})
                </h3>
                <form
                  onSubmit={handleLogInteraction}
                  className="mb-3 flex flex-wrap gap-2"
                >
                  <Select
                    value={intType}
                    onChange={(e) => setIntType(e.target.value as typeof intType)}
                    className="w-32"
                  >
                    <option value="call">Call</option>
                    <option value="meeting">Meeting</option>
                    <option value="visit">Visit</option>
                    <option value="demo">Demo</option>
                    <option value="discussion">Discussion</option>
                    <option value="note">Note</option>
                  </Select>
                  <Input
                    className="flex-1"
                    value={intSummary}
                    onChange={(e) => setIntSummary(e.target.value)}
                    placeholder="Record discussion, demo outcome, or pricing notes..."
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    Log
                  </Button>
                </form>
                <div className="space-y-1.5">
                  {interactions.length === 0 ? (
                    <p className="text-xs text-text-muted">
                      No interactions logged yet.
                    </p>
                  ) : (
                    interactions.map((item) => (
                      <div
                        key={item.id}
                        className="rounded border border-border-default px-3 py-2 text-xs"
                      >
                        <div className="flex justify-between">
                          <Badge tone="slate" className="capitalize">
                            {item.interaction_type}
                          </Badge>
                          <span className="text-text-muted">
                            {formatDateTime(item.occurred_at)}
                          </span>
                        </div>
                        <p className="mt-1 font-medium text-text-primary">
                          {item.summary}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="border-t border-border-default pt-4">
                <h3 className="mb-2 text-xs font-semibold text-text-primary">
                  Add Follow-up
                </h3>
                <form onSubmit={handleAddFollowUp} className="flex flex-wrap gap-2">
                  <Input
                    className="flex-1"
                    value={followTitle}
                    onChange={(e) => setFollowTitle(e.target.value)}
                    placeholder="Follow-up task..."
                  />
                  <Input
                    type="datetime-local"
                    className="w-full sm:w-48"
                    value={followDue}
                    onChange={(e) => setFollowDue(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    Add
                  </Button>
                </form>
              </div>
            </div>
          ) : null}
        </div>
      </Dialog>

      {scheduleOpen ? (
        <EventModal
          open={scheduleOpen}
          onClose={() => setScheduleOpen(false)}
          onSaved={async (saved) => {
            setScheduleOpen(false);
            if (saved) {
              const formattedWhen = new Date(saved.startAt).toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short",
              });
              const autoStage =
                stageCode === "new_lead" ||
                stageCode === "contacted" ||
                stageCode === "interested"
                  ? saved.categoryCode === "product_demo"
                    ? "product_demonstration"
                    : "meeting_scheduled"
                  : stageCode;
              const nextActionText = `${saved.title} scheduled · ${formattedWhen}`;
              await moveOpportunityStageAction({
                opportunityId: opp.id,
                stageCode: autoStage,
                nextAction: nextActionText,
              });
            }
            onSaved();
          }}
          currentEmployeeId={currentEmployeeId}
          categories={eventCategories}
          employees={employees}
          customers={customers}
          canOverrideConflict={canOverrideConflict}
          defaultCustomerId={opp.customer_id ?? ""}
          defaultOpportunityId={opp.id}
          defaultTitle={`${
            opp.customer?.business_name ??
            opp.lead?.business_name ??
            opp.lead?.lead_name ??
            opp.title
          } — ${
            stageCode === "product_demonstration"
              ? "Product Demo"
              : "Sales Meeting"
          }`}
          defaultCategoryCode={
            stageCode === "product_demonstration"
              ? "product_demo"
              : "sales_meeting"
          }
          defaultModuleSource="crm"
        />
      ) : null}
    </>
  );
}

function LostReasonDialog({
  opp,
  onClose,
  onSaved,
}: {
  opp: OpportunityView;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [lostReason, setLostReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await moveOpportunityStageAction({
      opportunityId: opp.id,
      stageCode: "lost",
      lostReason,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Mark "${opp.title}" as Lost`}
      description="Document why this opportunity was lost for management insights."
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}
        <Textarea
          required
          rows={3}
          value={lostReason}
          onChange={(e) => setLostReason(e.target.value)}
          placeholder="e.g., Price mismatch, competitor UV unit chosen, delayed capex..."
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={saving}>
            {saving ? "Saving..." : "Confirm Lost"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
