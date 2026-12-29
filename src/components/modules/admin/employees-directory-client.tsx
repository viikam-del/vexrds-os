"use client";

import * as React from "react";
import { KeyRound, Link2, Mail, Plus, Search, Shield, UserCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import type { CapabilityRow, PermissionRow, RoleRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import {
  generateEmployeeSetupLinkAction,
  inviteEmployeeAction,
  resendEmployeeInviteAction,
  setEmployeePermissionOverrideAction,
  updateEmployeeAction,
} from "@/modules/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/shared/status-badge";
import { getInitials } from "@/lib/utils";

interface Props {
  employees: EmployeeDirectoryItem[];
  roles: Array<RoleRow & { permissionIds?: string[] }>;
  permissions: PermissionRow[];
  capabilities: CapabilityRow[];
  overridesByEmployee: Record<string, Record<string, "allow" | "deny">>;
  canCreate: boolean;
  canEdit: boolean;
  initialSearch: string;
  openInviteOnLoad?: boolean;
}

export function EmployeesDirectoryClient({
  employees,
  roles,
  permissions,
  capabilities,
  overridesByEmployee,
  canCreate,
  canEdit,
  initialSearch,
  openInviteOnLoad = false,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [search, setSearch] = React.useState(initialSearch);
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [inviteOpen, setInviteOpen] = React.useState(openInviteOnLoad);
  const [editTarget, setEditTarget] =
    React.useState<EmployeeDirectoryItem | null>(null);
  const [overridesTarget, setOverridesTarget] =
    React.useState<EmployeeDirectoryItem | null>(null);
  const [setupBusyId, setSetupBusyId] = React.useState<string | null>(null);
  const [generatedLinkModal, setGeneratedLinkModal] = React.useState<{
    name: string;
    email: string;
    url: string;
  } | null>(null);

  async function handleCopySetupLink(emp: EmployeeDirectoryItem) {
    setSetupBusyId(emp.id);
    const res = await generateEmployeeSetupLinkAction(emp.id);
    setSetupBusyId(null);
    if (!res.ok) {
      toast({ title: res.error, tone: "error" });
      return;
    }
    try {
      await navigator.clipboard.writeText(res.data.setupUrl);
      toast({
        title: `Setup link copied for ${emp.full_name}`,
        description: "Share it directly with the employee so they can set their password.",
        tone: "success",
      });
    } catch {
      toast({
        title: `Setup link generated for ${emp.full_name}`,
        description: "Copy the link shown below and send it to the employee.",
        tone: "info",
      });
    }
    setGeneratedLinkModal({
      name: emp.full_name,
      email: res.data.email,
      url: res.data.setupUrl,
    });
  }

  async function handleResendInvite(emp: EmployeeDirectoryItem) {
    setSetupBusyId(emp.id);
    const res = await resendEmployeeInviteAction(emp.id);
    setSetupBusyId(null);
    if (!res.ok) {
      toast({ title: res.error, tone: "error" });
      return;
    }
    toast({
      title: `Setup email sent to ${res.data.email}`,
      description: "Also use 'Setup Link' if their email filter strips tokens.",
      tone: "success",
    });
  }

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (statusFilter !== "all" && emp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.full_name.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q) ||
        emp.employee_code.toLowerCase().includes(q)
      );
    });
  }, [employees, search, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter employees"
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-40"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="invited">Invited</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>

        {canCreate ? (
          <Button onClick={() => setInviteOpen(true)}>
            <Plus className="h-4 w-4" />
            Invite Employee
          </Button>
        ) : null}
      </div>

      {/* Mobile Employee Cards */}
      <div className="space-y-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="rounded-lg border border-border-default bg-surface px-4 py-8 text-center text-xs text-text-muted">
            No employees match the current filters.
          </div>
        ) : (
          filtered.map((emp) => (
            <div
              key={emp.id}
              className="rounded-lg border border-border-default bg-surface p-4 text-xs shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-primary text-xs font-semibold text-white">
                    {getInitials(emp.full_name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text-primary">
                      {emp.full_name}
                    </p>
                    <p className="truncate text-text-muted">
                      <span className="font-mono">{emp.employee_code}</span> ·{" "}
                      {emp.designation}
                    </p>
                  </div>
                </div>
                <StatusBadge status={emp.status} />
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1">
                {emp.roles.map((r) => (
                  <Badge key={r.id} tone="blue">
                    {r.name}
                  </Badge>
                ))}
                {emp.capabilities.map((c) => (
                  <Badge key={c.id} tone="slate">
                    {c.name}
                  </Badge>
                ))}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-2.5">
                <span className="truncate text-text-muted">{emp.email}</span>
                {canEdit ? (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {emp.status === "invited" ? (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={setupBusyId === emp.id}
                          onClick={() => handleCopySetupLink(emp)}
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          Setup Link
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={setupBusyId === emp.id}
                          onClick={() => handleResendInvite(emp)}
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Resend
                        </Button>
                      </>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setOverridesTarget(emp)}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Perms
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditTarget(emp)}
                    >
                      Manage
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-lg border border-border-default bg-surface md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border-default bg-subtle/70 text-xs font-medium text-text-secondary">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Designation & Manager</th>
                <th className="px-4 py-3">Roles</th>
                <th className="px-4 py-3">Capabilities</th>
                <th className="px-4 py-3">Status</th>
                {canEdit ? <th className="px-4 py-3 text-right">Action</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default">
              {filtered.map((emp) => (
                <tr key={emp.id} className="hover:bg-canvas/70">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-primary text-xs font-semibold text-white">
                        {getInitials(emp.full_name)}
                      </div>
                      <div>
                        <p className="font-medium text-text-primary">
                          {emp.full_name}
                        </p>
                        <p className="text-xs text-text-muted">
                          <span className="font-mono">{emp.employee_code}</span> ·{" "}
                          {emp.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-text-primary">{emp.designation}</p>
                    <p className="text-xs text-text-muted">
                      {emp.reporting_manager
                        ? `Reports to ${emp.reporting_manager.full_name}`
                        : "Top-level / Direct"}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {emp.roles.map((r) => (
                        <Badge key={r.id} tone="blue">
                          {r.name}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {emp.capabilities.length === 0 ? (
                        <span className="text-xs text-text-muted">—</span>
                      ) : (
                        emp.capabilities.map((c) => (
                          <Badge key={c.id} tone="slate">
                            {c.name}
                          </Badge>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={emp.status} />
                  </td>
                  {canEdit ? (
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {emp.status === "invited" ? (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={setupBusyId === emp.id}
                              onClick={() => handleCopySetupLink(emp)}
                            >
                              <Link2 className="h-3.5 w-3.5" />
                              Setup Link
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={setupBusyId === emp.id}
                              onClick={() => handleResendInvite(emp)}
                            >
                              <Mail className="h-3.5 w-3.5" />
                              Resend
                            </Button>
                          </>
                        ) : null}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setOverridesTarget(emp)}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Overrides
                          {Object.keys(overridesByEmployee[emp.id] ?? {}).length > 0
                            ? ` (${Object.keys(overridesByEmployee[emp.id] ?? {}).length})`
                            : ""}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditTarget(emp)}
                        >
                          Manage
                        </Button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEdit ? 6 : 5}
                    className="px-4 py-10 text-center text-xs text-text-muted"
                  >
                    No employees match the current filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      <EmployeeFormDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        roles={roles}
        capabilities={capabilities}
        managers={employees}
        onSuccess={(info) => {
          setInviteOpen(false);
          if (info?.inviteSent === false) {
            toast({
              title: "Employee profile saved",
              description: "Automatic email invite skipped (SUPABASE_SECRET_KEY not set).",
              tone: "info",
            });
          } else {
            toast({ title: "Employee invited and profile created.", tone: "success" });
          }
          router.refresh();
        }}
      />

      {editTarget ? (
        <EmployeeFormDialog
          open={Boolean(editTarget)}
          onClose={() => setEditTarget(null)}
          employee={editTarget}
          roles={roles}
          capabilities={capabilities}
          managers={employees.filter((e) => e.id !== editTarget.id)}
          onSuccess={() => {
            setEditTarget(null);
            toast({ title: "Employee profile updated.", tone: "success" });
            router.refresh();
          }}
        />
      ) : null}

      {overridesTarget ? (
        <EmployeeOverridesDialog
          employee={overridesTarget}
          roles={roles}
          permissions={permissions}
          initialOverrides={overridesByEmployee[overridesTarget.id] ?? {}}
          onClose={() => setOverridesTarget(null)}
          onChanged={() => router.refresh()}
        />
      ) : null}

      {generatedLinkModal ? (
        <Dialog
          open
          onClose={() => setGeneratedLinkModal(null)}
          title={`Direct Password Setup Link — ${generatedLinkModal.name}`}
          description={`Send this single-use setup link to ${generatedLinkModal.email} (works even if email scanners expired the original invite link).`}
          maxWidthClass="max-w-lg"
        >
          <div className="space-y-3">
            <Input
              readOnly
              value={generatedLinkModal.url}
              onFocus={(e) => e.currentTarget.select()}
              className="font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setGeneratedLinkModal(null)}
              >
                Close
              </Button>
              <Button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(generatedLinkModal.url);
                    toast({ title: "Copied to clipboard.", tone: "success" });
                  } catch {
                    toast({
                      title: "Select the text box and copy manually.",
                      tone: "info",
                    });
                  }
                }}
              >
                <Link2 className="h-3.5 w-3.5" />
                Copy Link
              </Button>
            </div>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

function EmployeeFormDialog({
  open,
  onClose,
  employee,
  roles,
  capabilities,
  managers,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  employee?: EmployeeDirectoryItem;
  roles: RoleRow[];
  capabilities: CapabilityRow[];
  managers: EmployeeDirectoryItem[];
  onSuccess: (info?: { inviteSent?: boolean }) => void;
}) {
  const isEdit = Boolean(employee);
  const [fullName, setFullName] = React.useState(employee?.full_name ?? "");
  const [email, setEmail] = React.useState(employee?.email ?? "");
  const normalizedEmail = email.trim();
  const isEmailValid =
    isEdit || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);
  const [phone, setPhone] = React.useState(employee?.phone ?? "");
  const [designation, setDesignation] = React.useState(
    employee?.designation ?? ""
  );
  const [reportingManagerId, setReportingManagerId] = React.useState(
    employee?.reporting_manager_id ?? ""
  );
  const [status, setStatus] = React.useState<"invited" | "active" | "inactive">(
    employee?.status ?? "invited"
  );
  const [isFieldEligible, setIsFieldEligible] = React.useState(
    employee?.is_field_eligible ?? false
  );
  const [selectedRoleIds, setSelectedRoleIds] = React.useState<string[]>(
    employee?.roles.map((r) => r.id) ?? []
  );
  const [selectedCapIds, setSelectedCapIds] = React.useState<string[]>(
    employee?.capabilities.map((c) => c.id) ?? []
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function toggleItem(list: string[], id: string, setter: (v: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const res = isEdit && employee
      ? await updateEmployeeAction({
          employeeId: employee.id,
          fullName,
          phone,
          designation,
          reportingManagerId: reportingManagerId || null,
          isFieldEligible,
          status,
          roleIds: selectedRoleIds,
          capabilityIds: selectedCapIds,
        })
      : await inviteEmployeeAction({
          fullName,
          email,
          phone,
          designation,
          reportingManagerId: reportingManagerId || null,
          isFieldEligible,
          roleIds: selectedRoleIds,
          capabilityIds: selectedCapIds,
        });

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (!isEdit && res.data && typeof res.data === "object" && "inviteSent" in res.data) {
      onSuccess({ inviteSent: Boolean(res.data.inviteSent) });
      return;
    }
    onSuccess();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEdit ? `Manage ${employee?.full_name}` : "Invite Employee"}
      description={
        isEdit
          ? "Update roles, capabilities, reporting manager, or account status."
          : "Creates an employee record and sends a workspace invitation email."
      }
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="emp-full-name"
              className="mb-1 block text-xs font-medium text-text-primary"
            >
              Full Name *
            </label>
            <Input
              id="emp-full-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="emp-work-email"
              className="mb-1 block text-xs font-medium text-text-primary"
            >
              Work Email *
            </label>
            <Input
              id="emp-work-email"
              type="email"
              required
              disabled={isEdit}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {!isEdit && email.trim().length > 0 && !isEmailValid ? (
              <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                Enter a valid work email address (e.g. name@company.com).
              </p>
            ) : null}
          </div>
          <div>
            <label
              htmlFor="emp-designation"
              className="mb-1 block text-xs font-medium text-text-primary"
            >
              Designation *
            </label>
            <Input
              id="emp-designation"
              required
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="e.g., Senior Service Engineer"
            />
          </div>
          <div>
            <label
              htmlFor="emp-phone"
              className="mb-1 block text-xs font-medium text-text-primary"
            >
              Phone Number
            </label>
            <Input
              id="emp-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="emp-reporting-manager"
              className="mb-1 block text-xs font-medium text-text-primary"
            >
              Reporting Manager
            </label>
            <Select
              id="emp-reporting-manager"
              value={reportingManagerId}
              onChange={(e) => setReportingManagerId(e.target.value)}
            >
              <option value="">None</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.designation})
                </option>
              ))}
            </Select>
          </div>

          {isEdit ? (
            <div>
              <label
                htmlFor="emp-account-status"
                className="mb-1 block text-xs font-medium text-text-primary"
              >
                Account Status
              </label>
              <Select
                id="emp-account-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as "invited" | "active" | "inactive")
                }
              >
                <option value="active">Active</option>
                <option value="invited">Invited</option>
                <option value="inactive">Inactive</option>
              </Select>
            </div>
          ) : null}
        </div>

        <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
          <input
            type="checkbox"
            checked={isFieldEligible}
            onChange={(e) => setIsFieldEligible(e.target.checked)}
          />
          Field-eligible (can be dispatched to on-site service calls & installations)
        </label>

        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-text-primary">
            <Shield className="h-3.5 w-3.5 text-text-muted" />
            Assigned Roles *
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {roles.map((role) => (
              <label
                key={role.id}
                className="flex items-start gap-2 rounded-md border border-border-default p-2.5 text-xs cursor-pointer hover:bg-subtle/50"
              >
                <input
                  type="checkbox"
                  checked={selectedRoleIds.includes(role.id)}
                  onChange={() =>
                    toggleItem(selectedRoleIds, role.id, setSelectedRoleIds)
                  }
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium text-text-primary">
                    {role.name}
                  </span>
                  <span className="block text-[11px] text-text-muted">
                    {role.description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-text-primary">
            <UserCheck className="h-3.5 w-3.5 text-text-muted" />
            Capabilities (Cross-Functional Skills)
          </p>
          <div className="flex flex-wrap gap-2">
            {capabilities.map((cap) => {
              const checked = selectedCapIds.includes(cap.id);
              return (
                <button
                  key={cap.id}
                  type="button"
                  onClick={() =>
                    toggleItem(selectedCapIds, cap.id, setSelectedCapIds)
                  }
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    checked
                      ? "border-brand-accent bg-blue-50 text-blue-700"
                      : "border-border-default bg-surface text-text-secondary hover:bg-subtle"
                  }`}
                >
                  {cap.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={saving || selectedRoleIds.length === 0 || !isEmailValid}
          >
            {saving
              ? "Saving..."
              : isEdit
                ? "Save Changes"
                : "Create & Send Invite"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function EmployeeOverridesDialog({
  employee,
  roles,
  permissions,
  initialOverrides,
  onClose,
  onChanged,
}: {
  employee: EmployeeDirectoryItem;
  roles: Array<RoleRow & { permissionIds?: string[] }>;
  permissions: PermissionRow[];
  initialOverrides: Record<string, "allow" | "deny">;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [overrides, setOverrides] =
    React.useState<Record<string, "allow" | "deny">>(initialOverrides);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [moduleFilter, setModuleFilter] = React.useState("all");

  const inheritedPermIds = React.useMemo(() => {
    const set = new Set<string>();
    const empRoleIds = new Set(employee.roles.map((r) => r.id));
    for (const role of roles) {
      if (empRoleIds.has(role.id)) {
        for (const pid of role.permissionIds ?? []) {
          set.add(pid);
        }
      }
    }
    return set;
  }, [employee.roles, roles]);

  const modules = React.useMemo(
    () => [...new Set(permissions.map((p) => p.module))],
    [permissions]
  );

  const visiblePermissions = React.useMemo(
    () =>
      moduleFilter === "all"
        ? permissions
        : permissions.filter((p) => p.module === moduleFilter),
    [permissions, moduleFilter]
  );

  async function handleChange(
    permissionId: string,
    effect: "inherit" | "allow" | "deny"
  ) {
    setBusyId(permissionId);
    const res = await setEmployeePermissionOverrideAction({
      employeeId: employee.id,
      permissionId,
      effect,
    });
    setBusyId(null);
    if (!res.ok) {
      toast({ title: res.error, tone: "error" });
      return;
    }
    setOverrides((prev) => {
      const next = { ...prev };
      if (effect === "inherit") {
        delete next[permissionId];
      } else {
        next[permissionId] = effect;
      }
      return next;
    });
    toast({ title: "Permission override saved.", tone: "success" });
    onChanged();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Permission Overrides — ${employee.full_name}`}
      description="Grant or revoke module actions for this employee without changing shared role templates."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-text-muted">Assigned roles:</span>
            {employee.roles.map((r) => (
              <Badge key={r.id} tone="blue">
                {r.name}
              </Badge>
            ))}
          </div>
          <Select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="w-full sm:w-40"
          >
            <option value="all">All Modules</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m.toUpperCase()}
              </option>
            ))}
          </Select>
        </div>

        <div className="max-h-[56vh] divide-y divide-border-default overflow-y-auto rounded-lg border border-border-default">
          {visiblePermissions.map((perm) => {
            const inherited = inheritedPermIds.has(perm.id);
            const current = overrides[perm.id] ?? "inherit";
            const effective =
              current === "allow"
                ? true
                : current === "deny"
                  ? false
                  : inherited;

            return (
              <div
                key={perm.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-text-primary">
                      {perm.module}.{perm.action}
                    </span>
                    <Badge tone={effective ? "emerald" : "slate"}>
                      {effective ? "Allowed" : "Denied"}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-text-muted">
                    {perm.description} (Role default:{" "}
                    {inherited ? "Allow" : "Deny"})
                  </p>
                </div>

                <Select
                  value={current}
                  disabled={busyId === perm.id}
                  onChange={(e) =>
                    handleChange(
                      perm.id,
                      e.target.value as "inherit" | "allow" | "deny"
                    )
                  }
                  className="w-36"
                >
                  <option value="inherit">
                    Inherit ({inherited ? "Allow" : "Deny"})
                  </option>
                  <option value="allow">Force Allow</option>
                  <option value="deny">Force Deny</option>
                </Select>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
