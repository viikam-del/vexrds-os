"use client";

import * as React from "react";
import { Compass, KeyRound, Monitor, Moon, Save, ShieldCheck, Smartphone, Sun, User } from "lucide-react";
import { useRouter } from "next/navigation";
import type { AuthContext } from "@/core/auth/context";
import { createBrowserSupabaseClient } from "@/core/db/client";
import { updateOwnProfileAction } from "@/modules/admin/actions";
import { readOfflinePartsQueue } from "@/modules/service/offline-queue";
import { triggerPlatformTour } from "@/components/layout/platform-tour";
import { useTheme, type ThemePreference } from "@/components/layout/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export function AccountSettingsClient({ auth }: { auth: AuthContext }) {
  const router = useRouter();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = React.useState(auth.employee.full_name);
  const [phone, setPhone] = React.useState(auth.employee.phone ?? "");
  const [savingProfile, setSavingProfile] = React.useState(false);

  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [savingPassword, setSavingPassword] = React.useState(false);

  const isOnline = React.useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("online", onStoreChange);
      window.addEventListener("offline", onStoreChange);
      return () => {
        window.removeEventListener("online", onStoreChange);
        window.removeEventListener("offline", onStoreChange);
      };
    },
    () => (typeof navigator !== "undefined" ? navigator.onLine : true),
    () => true
  );

  const offlineCount = React.useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      return () => window.removeEventListener("storage", onStoreChange);
    },
    () => readOfflinePartsQueue().length,
    () => 0
  );

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    const res = await updateOwnProfileAction({ fullName, phone });
    setSavingProfile(false);
    if (!res.ok) {
      toast({ title: res.error, tone: "error" });
      return;
    }
    toast({ title: "Profile updated.", tone: "success" });
    router.refresh();
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast({ title: "Password must be at least 8 characters.", tone: "error" });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: "Passwords do not match.", tone: "error" });
      return;
    }
    setSavingPassword(true);
    const supabase = createBrowserSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setSavingPassword(false);
    if (error) {
      toast({ title: error.message, tone: "error" });
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    toast({ title: "Password updated successfully.", tone: "success" });
  }

  const groupedPermissions = React.useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const perm of auth.permissions) {
      const [mod, act] = perm.split(".");
      if (!mod || !act) continue;
      const list = groups.get(mod) ?? [];
      list.push(act);
      groups.set(mod, list);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [auth.permissions]);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-text-muted" />
              Personal Profile
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-primary">
                    Employee Code
                  </label>
                  <Input
                    value={auth.employee.employee_code}
                    disabled
                    className="font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-primary">
                    Work Email
                  </label>
                  <Input value={auth.employee.email} disabled />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  Full Name *
                </label>
                <Input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-primary">
                    Phone Number
                  </label>
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 ..."
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-primary">
                    Designation
                  </label>
                  <Input value={auth.employee.designation} disabled />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={savingProfile}>
                  <Save className="h-3.5 w-3.5" />
                  {savingProfile ? "Saving..." : "Save Profile"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-text-muted" />
              Change Password
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  New Password *
                </label>
                <Input
                  type="password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  Confirm New Password *
                </label>
                <Input
                  type="password"
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password"
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" variant="secondary" disabled={savingPassword}>
                  {savingPassword ? "Updating..." : "Update Password"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-text-muted" />
            Assigned Roles, Capabilities &amp; Permissions
          </CardTitle>
          <Badge tone="blue" className="capitalize">
            Workspace Persona: {auth.persona.replace("_", " ")}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-text-muted">Roles:</span>
            {auth.roles.map((r) => (
              <Badge key={r.id} tone="blue">
                {r.name}
              </Badge>
            ))}
            <span className="ml-2 font-medium text-text-muted">
              Capabilities:
            </span>
            {auth.capabilities.length === 0 ? (
              <span className="text-text-muted">None assigned</span>
            ) : (
              auth.capabilities.map((c) => (
                <Badge key={c.id} tone="slate">
                  {c.name}
                </Badge>
              ))
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {groupedPermissions.map(([mod, actions]) => (
              <div
                key={mod}
                className="rounded-md border border-border-default bg-canvas px-3 py-2"
              >
                <p className="font-mono text-[11px] font-semibold uppercase text-text-primary">
                  {mod}
                </p>
                <p className="mt-1 text-[11px] text-text-secondary">
                  {actions.join(", ")}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sun className="h-4 w-4 text-text-muted dark:hidden" />
            <Moon className="hidden h-4 w-4 text-text-muted dark:block" />
            Appearance
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-text-secondary">
            Choose Light, Dark, or follow your device&apos;s system preference.
          </div>
          <div className="inline-flex rounded-lg border border-border-default bg-canvas p-1">
            {(
              [
                { id: "light", label: "Light", icon: Sun },
                { id: "dark", label: "Dark", icon: Moon },
                { id: "system", label: "System", icon: Monitor },
              ] as Array<{
                id: ThemePreference;
                label: string;
                icon: typeof Sun;
              }>
            ).map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-surface text-text-primary shadow-2xs ring-1 ring-border-default"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-text-muted" />
            Mobile App (PWA) &amp; Offline Field Queue
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={triggerPlatformTour}
            >
              <Compass className="h-3.5 w-3.5" />
              Replay Platform Tour
            </Button>
            <Badge tone={isOnline ? "emerald" : "amber"}>
              {isOnline ? "Online" : "Offline"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-1 text-xs text-text-secondary">
          <p>
            Install Company OS on Android/iOS from your browser menu (&ldquo;Add to Home Screen&rdquo;) for full-screen field service access.
          </p>
          <p>
            Pending offline parts waiting to sync on this device:{" "}
            <strong className="text-text-primary">{offlineCount}</strong>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
