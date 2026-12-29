"use client";

import * as React from "react";
import { RotateCcw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatDateTime, getDateKeyInTimeZone } from "@/lib/utils";

export interface AuditLogItem {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  new_values: unknown;
  created_at: string;
  actor: {
    id?: string;
    full_name: string | null;
    email: string | null;
  } | null;
}

export function AuditLogsClient({
  logs,
  timeZone,
}: {
  logs: AuditLogItem[];
  timeZone: string;
}) {
  const [search, setSearch] = React.useState("");
  const [actorFilter, setActorFilter] = React.useState("all");
  const [actionFilter, setActionFilter] = React.useState("all");
  const [entityFilter, setEntityFilter] = React.useState("all");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");

  const actors = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const log of logs) {
      const name = log.actor?.full_name ?? "System";
      const key = log.actor?.email ?? name;
      map.set(key, name);
    }
    return Array.from(map.entries()).map(([key, name]) => ({ key, name }));
  }, [logs]);

  const actions = React.useMemo(
    () => Array.from(new Set(logs.map((l) => l.action))).sort(),
    [logs]
  );

  const entityTypes = React.useMemo(
    () => Array.from(new Set(logs.map((l) => l.entity_type))).sort(),
    [logs]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      const actorKey = log.actor?.email ?? log.actor?.full_name ?? "System";
      if (actorFilter !== "all" && actorKey !== actorFilter) return false;
      if (actionFilter !== "all" && log.action !== actionFilter) return false;
      if (entityFilter !== "all" && log.entity_type !== entityFilter) {
        return false;
      }
      if (dateFrom || dateTo) {
        const logDateKey = getDateKeyInTimeZone(log.created_at, timeZone);
        if (dateFrom && logDateKey < dateFrom) return false;
        if (dateTo && logDateKey > dateTo) return false;
      }
      if (!q) return true;
      const changesText = JSON.stringify(log.new_values ?? {}).toLowerCase();
      return (
        log.action.toLowerCase().includes(q) ||
        log.entity_type.toLowerCase().includes(q) ||
        (log.entity_id ?? "").toLowerCase().includes(q) ||
        (log.actor?.full_name ?? "system").toLowerCase().includes(q) ||
        (log.actor?.email ?? "").toLowerCase().includes(q) ||
        changesText.includes(q)
      );
    });
  }, [
    logs,
    search,
    actorFilter,
    actionFilter,
    entityFilter,
    dateFrom,
    dateTo,
    timeZone,
  ]);

  const hasFilters =
    Boolean(search.trim()) ||
    actorFilter !== "all" ||
    actionFilter !== "all" ||
    entityFilter !== "all" ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  function resetFilters() {
    setSearch("");
    setActorFilter("all");
    setActionFilter("all");
    setEntityFilter("all");
    setDateFrom("");
    setDateTo("");
  }

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="space-y-2.5 rounded-lg border border-border-default bg-surface p-3.5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-text-muted sm:top-2.5" />
            <Input
              aria-label="Search audit logs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actor, action, ID, or value..."
              className="pl-8"
            />
          </div>
          <Select
            aria-label="Filter by actor"
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
          >
            <option value="all">All Actors</option>
            {actors.map((a) => (
              <option key={a.key} value={a.key}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          >
            <option value="all">All Actions</option>
            {actions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by entity type"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
          >
            <option value="all">All Entities</option>
            {entityTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
            <span>Date range:</span>
            <Input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-36 sm:h-8 sm:text-xs"
            />
            <span className="text-text-muted">to</span>
            <Input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-36 sm:h-8 sm:text-xs"
            />
          </div>
          <div className="flex items-center gap-3 text-xs text-text-muted">
            <span>
              Showing {filtered.length} of {logs.length} record(s)
            </span>
            {hasFilters ? (
              <Button size="sm" variant="ghost" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Mobile Audit Cards */}
      <div className="space-y-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="rounded-lg border border-border-default bg-surface px-4 py-10 text-center text-xs text-text-muted">
            No audit records match your filters.
          </div>
        ) : (
          filtered.map((log) => (
            <div
              key={log.id}
              className="rounded-lg border border-border-default bg-surface p-3.5 text-xs shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone="slate" className="font-mono">
                  {log.action}
                </Badge>
                <span className="font-mono text-[11px] text-text-muted">
                  {formatDateTime(log.created_at, timeZone)}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-text-primary">
                  {log.actor?.full_name ?? "System"}
                </span>
                <span className="text-text-secondary">
                  {log.entity_type}
                  {log.entity_id ? ` · ${log.entity_id.slice(0, 8)}` : ""}
                </span>
              </div>
              <pre className="mt-2 overflow-x-auto rounded bg-canvas p-2 font-mono text-[11px] text-text-secondary whitespace-pre-wrap break-all">
                {JSON.stringify(log.new_values ?? {}, null, 0)}
              </pre>
            </div>
          ))
        )}
      </div>

      {/* Desktop Audit Table */}
      <div className="hidden overflow-hidden rounded-lg border border-border-default bg-surface md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border-default bg-subtle/70 text-xs font-medium text-text-secondary">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Changes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-xs text-text-muted"
                  >
                    No audit records match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="align-top hover:bg-canvas/70">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-text-secondary">
                      {formatDateTime(log.created_at, timeZone)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium text-text-primary">
                        {log.actor?.full_name ?? "System"}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {log.actor?.email ?? "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="slate" className="font-mono">
                        {log.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">
                      <span className="font-medium text-text-primary">
                        {log.entity_type}
                      </span>
                      {log.entity_id ? (
                        <p className="font-mono text-[11px] text-text-muted">
                          {log.entity_id.slice(0, 8)}...
                        </p>
                      ) : null}
                    </td>
                    <td className="max-w-md px-4 py-3 font-mono text-[11px] text-text-secondary">
                      <pre className="whitespace-pre-wrap break-all">
                        {JSON.stringify(log.new_values ?? {}, null, 0)}
                      </pre>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
