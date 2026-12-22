"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import type { PermissionRow, RoleRow } from "@/core/db/types";
import {
  createRoleAction,
  toggleRolePermissionAction,
} from "@/modules/admin/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface Props {
  roles: Array<RoleRow & { permissionIds: string[] }>;
  permissions: PermissionRow[];
  canEdit: boolean;
  canCreate: boolean;
}

export function RolesMatrixClient({
  roles,
  permissions,
  canEdit,
  canCreate,
}: Props) {
  const router = useRouter();
  const [selectedRoleId, setSelectedRoleId] = React.useState(
    roles[0]?.id ?? ""
  );
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? roles[0];

  const groupedPermissions = React.useMemo(() => {
    const map = new Map<string, PermissionRow[]>();
    for (const perm of permissions) {
      const list = map.get(perm.module) ?? [];
      list.push(perm);
      map.set(perm.module, list);
    }
    return Array.from(map.entries());
  }, [permissions]);

  async function handleToggle(permissionId: string, currentlyEnabled: boolean) {
    if (!selectedRole || !canEdit) return;
    setError(null);
    setBusyKey(permissionId);
    const res = await toggleRolePermissionAction({
      roleId: selectedRole.id,
      permissionId,
      enabled: !currentlyEnabled,
    });
    setBusyKey(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {roles.map((role) => (
            <button
              key={role.id}
              type="button"
              onClick={() => setSelectedRoleId(role.id)}
              className={`rounded-md border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                selectedRole?.id === role.id
                  ? "border-brand-accent bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                  : "border-border-default bg-surface text-text-secondary hover:bg-subtle"
              }`}
            >
              {role.name}
            </button>
          ))}
        </div>

        {canCreate ? (
          <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Custom Role
          </Button>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {selectedRole ? (
        <div className="overflow-hidden rounded-lg border border-border-default bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-5 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-text-primary">
                  {selectedRole.name}
                </h2>
                {selectedRole.is_system ? (
                  <Badge tone="slate">System Default</Badge>
                ) : (
                  <Badge tone="indigo">Custom Role</Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-text-secondary">
                {selectedRole.description ?? "Custom permission profile"}
              </p>
            </div>
            <span className="text-xs text-text-muted">
              {selectedRole.permissionIds.length} of {permissions.length} actions granted
            </span>
          </div>

          <div className="divide-y divide-border-default">
            {groupedPermissions.map(([moduleName, perms]) => (
              <div key={moduleName} className="px-5 py-4">
                <h3 className="mb-3 text-xs font-medium capitalize text-text-muted">
                  {moduleName}
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {perms.map((perm) => {
                    const enabled = selectedRole.permissionIds.includes(perm.id);
                    const isBusy = busyKey === perm.id;
                    return (
                      <label
                        key={perm.id}
                        className={`flex items-start gap-2.5 rounded-md border p-3 text-xs transition-colors ${
                          enabled
                            ? "border-blue-200 bg-blue-50/40 dark:border-blue-900/60 dark:bg-blue-950/30"
                            : "border-border-default bg-surface"
                        } ${canEdit ? "cursor-pointer hover:bg-subtle/60" : "opacity-80"}`}
                      >
                        <input
                          type="checkbox"
                          checked={enabled}
                          disabled={!canEdit || isBusy}
                          onChange={() => handleToggle(perm.id, enabled)}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="block font-mono text-[12px] font-semibold text-text-primary">
                            {perm.module}.{perm.action}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-text-secondary">
                            {perm.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <CreateRoleDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}

function CreateRoleDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = React.useState("");
  const [code, setCode] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await createRoleAction({ name, code, description });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setName("");
    setCode("");
    setDescription("");
    onCreated();
  }

  return (
    <Dialog open={open} onClose={onClose} title="Create Custom Role">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <div>
          <label className="mb-1 block text-xs font-medium text-text-primary">
            Role Name *
          </label>
          <Input
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!code) {
                setCode(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "_")
                    .replace(/^_|_$/g, "")
                );
              }
            }}
            placeholder="e.g., Senior Sales Engineer"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-primary">
            Role Code *
          </label>
          <Input
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="senior_sales_engineer"
            className="font-mono"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-primary">
            Description
          </label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Handles technical consultations and key accounts"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Creating..." : "Create Role"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
