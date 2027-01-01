"use client";

import * as React from "react";
import {
  CalendarPlus,
  Camera,
  Loader2,
  MapPin,
  Pencil,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  AttendanceMode,
  AttendancePolicyRow,
  CompanyHolidayRow,
  EmployeeAttendanceProfileRow,
  HolidayType,
  LeaveBalanceRow,
  LeaveType,
} from "@/core/db/types";
import {
  adjustLeaveBalanceAction,
  deleteCompanyHolidayAction,
  updateAttendancePolicyAction,
  uploadEmployeeReferenceSelfieAction,
  upsertCompanyHolidayAction,
  upsertEmployeeAttendanceProfileAction,
} from "@/modules/attendance/actions";
import type { AdminEmployeeLite } from "@/components/modules/attendance/muster-roll-grid";
import { GeoPinInput } from "@/components/modules/attendance/geo-pin-input";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormField,
  FormFooter,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

export interface AdminEmployeeProfileView {
  employee: AdminEmployeeLite;
  profile: EmployeeAttendanceProfileRow | null;
}

interface AttendanceSetupPanelProps {
  policy: AttendancePolicyRow;
  holidays: CompanyHolidayRow[];
  employeeProfiles: AdminEmployeeProfileView[];
  balanceEmployeeId: string;
  balanceYear: number;
  selectedEmployeeBalances: LeaveBalanceRow[];
  isBalanceLoading: boolean;
  onSelectBalanceTarget: (employeeId: string, year: number) => void;
  onDataChanged: () => void;
}

const ATTENDANCE_MODE_OPTIONS: Array<{ value: AttendanceMode; label: string }> = [
  {
    value: "home_exclusion_only",
    label: "Home Exclusion Only (field staff)",
  },
  {
    value: "office_and_home",
    label: "Office Geofence + Home Exclusion",
  },
  { value: "office_only", label: "Office Only" },
  { value: "unrestricted", label: "Unrestricted" },
];

const HOLIDAY_TYPE_META: Record<
  HolidayType,
  { label: string; tone: BadgeTone }
> = {
  public: { label: "Public", tone: "indigo" },
  company: { label: "Company", tone: "emerald" },
  optional: { label: "Optional", tone: "slate" },
};

const EDITABLE_LEAVE_TYPES: Array<{ type: LeaveType; label: string }> = [
  { type: "casual", label: "Casual Leave" },
  { type: "sick", label: "Sick Leave" },
  { type: "earned", label: "Earned Leave" },
  { type: "comp_off", label: "Comp Off" },
];

function PolicyFormSection({
  policy,
  onSaved,
}: {
  policy: AttendancePolicyRow;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [rolloutDate, setRolloutDate] = React.useState(policy.rollout_date);
  const [officeName, setOfficeName] = React.useState(policy.office_name ?? "");
  const [officeAddress, setOfficeAddress] = React.useState(
    policy.office_address ?? ""
  );
  const [officeLat, setOfficeLat] = React.useState<number | null>(
    policy.office_lat
  );
  const [officeLng, setOfficeLng] = React.useState<number | null>(
    policy.office_lng
  );
  const [officeRadiusM, setOfficeRadiusM] = React.useState<number>(
    policy.office_radius_m
  );
  const [officeGeoValid, setOfficeGeoValid] = React.useState<boolean>(
    (policy.office_lat != null) === (policy.office_lng != null) &&
      Number.isInteger(policy.office_radius_m) &&
      policy.office_radius_m >= 20 &&
      policy.office_radius_m <= 5000
  );
  const [defaultHomeExclusionRadiusM, setDefaultHomeExclusionRadiusM] =
    React.useState(String(policy.default_home_exclusion_radius_m));
  const [defaultAttendanceMode, setDefaultAttendanceMode] =
    React.useState<AttendanceMode>(policy.default_attendance_mode);
  const [shiftGraceMinutes, setShiftGraceMinutes] = React.useState(
    String(policy.shift_grace_minutes)
  );
  const [halfDayThresholdMinutes, setHalfDayThresholdMinutes] = React.useState(
    String(policy.half_day_threshold_minutes)
  );
  const [fullDayThresholdMinutes, setFullDayThresholdMinutes] = React.useState(
    String(policy.full_day_threshold_minutes)
  );
  const [unknownStopThresholdMinutes, setUnknownStopThresholdMinutes] =
    React.useState(String(policy.unknown_stop_threshold_minutes));
  const [maxGpsAccuracyM, setMaxGpsAccuracyM] = React.useState(
    String(policy.max_gps_accuracy_m)
  );
  const [requireSelfieOnPunch, setRequireSelfieOnPunch] = React.useState(
    policy.require_selfie_on_punch
  );
  const [casualQuota, setCasualQuota] = React.useState(
    String(policy.default_annual_leave_quota?.casual ?? 12)
  );
  const [sickQuota, setSickQuota] = React.useState(
    String(policy.default_annual_leave_quota?.sick ?? 6)
  );
  const [earnedQuota, setEarnedQuota] = React.useState(
    String(policy.default_annual_leave_quota?.earned ?? 12)
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!officeGeoValid) {
      setError(
        "Fix invalid office coordinates or geofence radius before saving."
      );
      return;
    }

    const halfDayNum = Number(halfDayThresholdMinutes);
    const fullDayNum = Number(fullDayThresholdMinutes);
    if (fullDayNum < halfDayNum) {
      setError(
        "Full-day threshold must be greater than or equal to half-day threshold."
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const nextQuota: Record<string, number> = {
        ...policy.default_annual_leave_quota,
        casual: Number(casualQuota),
        sick: Number(sickQuota),
        earned: Number(earnedQuota),
      };

      const res = await updateAttendancePolicyAction({
        rolloutDate,
        officeName: officeName.trim() || null,
        officeAddress: officeAddress.trim() || null,
        officeLat,
        officeLng,
        officeRadiusM,
        defaultHomeExclusionRadiusM: Number(defaultHomeExclusionRadiusM),
        defaultAttendanceMode,
        shiftGraceMinutes: Number(shiftGraceMinutes),
        halfDayThresholdMinutes: halfDayNum,
        fullDayThresholdMinutes: fullDayNum,
        unknownStopThresholdMinutes: Number(unknownStopThresholdMinutes),
        maxGpsAccuracyM: Number(maxGpsAccuracyM),
        requireSelfieOnPunch,
        defaultAnnualLeaveQuota: nextQuota,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: "Attendance policy updated",
      });
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save attendance policy."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-text-muted" />
          Company Attendance Policy
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <FormAlert message={error} />

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField
              label="Rollout Date"
              required
              hint="Dates before rollout show as N/A"
            >
              <Input
                type="date"
                value={rolloutDate}
                onChange={(e) => setRolloutDate(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Office Name">
              <Input
                value={officeName}
                onChange={(e) => setOfficeName(e.target.value)}
                placeholder="e.g., Mumbai Head Office"
              />
            </FormField>
            <FormField label="Default Attendance Mode" required>
              <Select
                value={defaultAttendanceMode}
                onChange={(e) =>
                  setDefaultAttendanceMode(e.target.value as AttendanceMode)
                }
              >
                {ATTENDANCE_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormField label="Office Address">
            <Input
              value={officeAddress}
              onChange={(e) => setOfficeAddress(e.target.value)}
              placeholder="Street, area, city"
            />
          </FormField>

          <GeoPinInput
            label="Office Geofence Pin & Radius"
            value={{ lat: officeLat, lng: officeLng, geoSource: null }}
            onChange={(next) => {
              setOfficeLat(next.lat);
              setOfficeLng(next.lng);
            }}
            showRadius
            radiusM={officeRadiusM}
            onRadiusChange={setOfficeRadiusM}
            onValidityChange={setOfficeGeoValid}
          />

          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <FormField label="Default Home Exclusion (m)" required>
              <Input
                type="number"
                min={50}
                max={10000}
                value={defaultHomeExclusionRadiusM}
                onChange={(e) => setDefaultHomeExclusionRadiusM(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Shift Grace (min)" required>
              <Input
                type="number"
                min={0}
                max={180}
                value={shiftGraceMinutes}
                onChange={(e) => setShiftGraceMinutes(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Half-Day Threshold (min)" required>
              <Input
                type="number"
                min={60}
                max={720}
                value={halfDayThresholdMinutes}
                onChange={(e) => setHalfDayThresholdMinutes(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Full-Day Threshold (min)" required>
              <Input
                type="number"
                min={120}
                max={960}
                value={fullDayThresholdMinutes}
                onChange={(e) => setFullDayThresholdMinutes(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Unknown Stop Flag (min)" required>
              <Input
                type="number"
                min={5}
                max={240}
                value={unknownStopThresholdMinutes}
                onChange={(e) => setUnknownStopThresholdMinutes(e.target.value)}
                required
              />
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <FormField label="Max GPS Accuracy (m)" required>
              <Input
                type="number"
                min={20}
                max={2000}
                value={maxGpsAccuracyM}
                onChange={(e) => setMaxGpsAccuracyM(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Casual Quota (days/yr)" required>
              <Input
                type="number"
                step="0.5"
                min={0}
                max={365}
                value={casualQuota}
                onChange={(e) => setCasualQuota(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Sick Quota (days/yr)" required>
              <Input
                type="number"
                step="0.5"
                min={0}
                max={365}
                value={sickQuota}
                onChange={(e) => setSickQuota(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Earned Quota (days/yr)" required>
              <Input
                type="number"
                step="0.5"
                min={0}
                max={365}
                value={earnedQuota}
                onChange={(e) => setEarnedQuota(e.target.value)}
                required
              />
            </FormField>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-text-primary cursor-pointer">
            <input
              type="checkbox"
              checked={requireSelfieOnPunch}
              onChange={(e) => setRequireSelfieOnPunch(e.target.checked)}
              className="h-4 w-4 rounded border-border-default accent-brand-accent"
            />
            Require live selfie on check-in and check-out
          </label>

          {!officeGeoValid ? (
            <p
              role="alert"
              className="text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              Office coordinates or geofence radius are invalid. Fix them above
              to enable saving.
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={saving || !officeGeoValid}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {saving ? "Saving..." : "Save Policy"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function HolidaysSection({
  holidays,
  onChanged,
}: {
  holidays: CompanyHolidayRow[];
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [holidayDate, setHolidayDate] = React.useState("");
  const [name, setName] = React.useState("");
  const [holidayType, setHolidayType] = React.useState<HolidayType>("public");
  const [isActive, setIsActive] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] =
    React.useState<CompanyHolidayRow | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function resetForm() {
    setEditingId(null);
    setHolidayDate("");
    setName("");
    setHolidayType("public");
    setIsActive(true);
    setError(null);
  }

  function startEdit(holiday: CompanyHolidayRow) {
    setEditingId(holiday.id);
    setHolidayDate(holiday.holiday_date);
    setName(holiday.name);
    setHolidayType(holiday.holiday_type);
    setIsActive(holiday.is_active);
    setError(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await upsertCompanyHolidayAction({
        holidayDate,
        name: name.trim(),
        holidayType,
        isActive,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: editingId ? "Holiday updated" : "Holiday saved",
        description: `${name.trim()} (${holidayDate})`,
      });
      resetForm();
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save company holiday."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(holiday: CompanyHolidayRow) {
    setTogglingId(holiday.id);
    setError(null);
    try {
      const res = await upsertCompanyHolidayAction({
        holidayDate: holiday.holiday_date,
        name: holiday.name,
        holidayType: holiday.holiday_type,
        isActive: !holiday.is_active,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: holiday.is_active ? "Holiday deactivated" : "Holiday activated",
      });
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update holiday status."
      );
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await deleteCompanyHolidayAction(deleteTarget.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: "Holiday deleted",
        description: `${deleteTarget.name} (${deleteTarget.holiday_date})`,
      });
      setDeleteTarget(null);
      if (editingId === deleteTarget.id) resetForm();
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete company holiday."
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarPlus className="h-4 w-4 text-text-muted" />
          Company Holidays
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <FormAlert message={error} />

        <form
          onSubmit={(e) => void handleSave(e)}
          className="grid gap-3 rounded-lg border border-border-default bg-canvas/55 p-3.5 sm:grid-cols-12 sm:items-end"
        >
          <div className="sm:col-span-3">
            <FormField
              label="Date"
              required
              hint={editingId ? "Delete to move date" : undefined}
            >
              <Input
                type="date"
                value={holidayDate}
                disabled={Boolean(editingId)}
                onChange={(e) => setHolidayDate(e.target.value)}
                required
              />
            </FormField>
          </div>
          <div className="sm:col-span-4">
            <FormField label="Holiday Name" required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Republic Day"
                required
                minLength={2}
              />
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <FormField label="Type" required>
              <Select
                value={holidayType}
                onChange={(e) => setHolidayType(e.target.value as HolidayType)}
              >
                <option value="public">Public</option>
                <option value="company">Company</option>
                <option value="optional">Optional</option>
              </Select>
            </FormField>
          </div>
          <div className="flex items-center gap-2 pb-2 sm:col-span-1">
            <label className="flex items-center gap-1.5 text-xs text-text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-border-default accent-brand-accent"
              />
              Active
            </label>
          </div>
          <div className="flex gap-1.5 sm:col-span-2 sm:justify-end">
            {editingId ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={resetForm}
              >
                Cancel
              </Button>
            ) : null}
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Update" : "Add"}
            </Button>
          </div>
        </form>

        {holidays.length === 0 ? (
          <p className="py-4 text-center text-xs text-text-muted">
            No holidays configured yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-default text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {holidays.map((holiday) => {
                  const typeMeta = HOLIDAY_TYPE_META[holiday.holiday_type];
                  return (
                    <tr key={holiday.id}>
                      <td className="py-2.5 pr-3 font-mono text-text-primary">
                        {holiday.holiday_date}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-text-primary">
                        {holiday.name}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={typeMeta.tone}>{typeMeta.label}</Badge>
                      </td>
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          disabled={togglingId === holiday.id}
                          onClick={() => void handleToggleActive(holiday)}
                          className="cursor-pointer disabled:opacity-50"
                        >
                          <Badge tone={holiday.is_active ? "emerald" : "slate"}>
                            {holiday.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </button>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Edit ${holiday.name}`}
                            onClick={() => startEdit(holiday)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete ${holiday.name}`}
                            onClick={() => setDeleteTarget(holiday)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
          title="Delete Holiday"
          description={
            deleteTarget
              ? `Remove "${deleteTarget.name}" (${deleteTarget.holiday_date}) from the company holiday calendar?`
              : ""
          }
          confirmLabel="Delete Holiday"
          loading={deleting}
        />
      </CardContent>
    </Card>
  );
}

function EmployeeGeofenceEditForm({
  item,
  onSaved,
  onCancel,
}: {
  item: AdminEmployeeProfileView;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const profile = item.profile;
  const [joiningDate, setJoiningDate] = React.useState(
    profile?.joining_date ?? ""
  );
  const [homeAddress, setHomeAddress] = React.useState(
    profile?.home_address ?? ""
  );
  const [homeLat, setHomeLat] = React.useState<number | null>(
    profile?.home_lat ?? null
  );
  const [homeLng, setHomeLng] = React.useState<number | null>(
    profile?.home_lng ?? null
  );
  const [homeGeoValid, setHomeGeoValid] = React.useState<boolean>(
    (profile?.home_lat != null) === (profile?.home_lng != null)
  );
  const [homeExclusionRadiusM, setHomeExclusionRadiusM] = React.useState(
    profile?.home_exclusion_radius_m != null
      ? String(profile.home_exclusion_radius_m)
      : ""
  );
  const [attendanceMode, setAttendanceMode] = React.useState<
    AttendanceMode | ""
  >(profile?.attendance_mode ?? "");
  const [hasReferenceSelfie, setHasReferenceSelfie] = React.useState(
    Boolean(profile?.reference_selfie_path)
  );
  const [refPreviewUrl, setRefPreviewUrl] = React.useState<string | null>(null);
  const [loadingRefPreview, setLoadingRefPreview] = React.useState(false);
  const [uploadingRefPhoto, setUploadingRefPhoto] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleViewReferencePhoto() {
    setLoadingRefPreview(true);
    try {
      const res = await fetch(
        `/api/attendance/reference-selfie-url?employeeId=${encodeURIComponent(item.employee.id)}`,
        { cache: "no-store" }
      );
      const body = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !body.url) {
        toast({
          tone: "error",
          title: "Could not load reference photo",
          description: body.error ?? "Photo not found.",
        });
        return;
      }
      setRefPreviewUrl(body.url);
    } finally {
      setLoadingRefPreview(false);
    }
  }

  async function handleReferencePhotoSelected(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingRefPhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await uploadEmployeeReferenceSelfieAction(
        item.employee.id,
        fd
      );
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Upload failed",
          description: res.error,
        });
        return;
      }
      setHasReferenceSelfie(true);
      setRefPreviewUrl(null);
      toast({
        tone: "success",
        title: "Reference photo updated",
        description: "New check-in selfies will compare against this photo.",
      });
    } finally {
      setUploadingRefPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!homeGeoValid) {
      setError("Fix invalid home coordinates before saving.");
      return;
    }

    const radiusVal = homeExclusionRadiusM.trim()
      ? Number(homeExclusionRadiusM.trim())
      : null;
    if (
      radiusVal !== null &&
      (!Number.isInteger(radiusVal) || radiusVal < 50 || radiusVal > 10000)
    ) {
      setError(
        "Home exclusion radius override must be a whole number between 50 and 10000 m."
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await upsertEmployeeAttendanceProfileAction({
        employeeId: item.employee.id,
        joiningDate: joiningDate.trim() || null,
        homeAddress: homeAddress.trim() || null,
        homeLat,
        homeLng,
        homeExclusionRadiusM: radiusVal,
        attendanceMode: attendanceMode === "" ? null : attendanceMode,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: "Employee attendance profile saved",
        description: item.employee.full_name,
      });
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to save employee attendance profile."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <FormAlert message={error} />

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          label="Joining Date"
          hint="Dates before joining show as N/A in muster roll"
        >
          <Input
            type="date"
            value={joiningDate}
            onChange={(e) => setJoiningDate(e.target.value)}
          />
        </FormField>

        <FormField label="Attendance Mode Override">
          <Select
            value={attendanceMode}
            onChange={(e) =>
              setAttendanceMode(e.target.value as AttendanceMode | "")
            }
          >
            <option value="">Use company default</option>
            {ATTENDANCE_MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </FormField>
      </div>

      <FormField label="Home Address">
        <Input
          value={homeAddress}
          onChange={(e) => setHomeAddress(e.target.value)}
          placeholder="Residential address used for exclusion verification"
        />
      </FormField>

      <GeoPinInput
        label="Home Exclusion Pin"
        value={{ lat: homeLat, lng: homeLng, geoSource: null }}
        onChange={(next) => {
          setHomeLat(next.lat);
          setHomeLng(next.lng);
        }}
        showRadius={false}
        onValidityChange={setHomeGeoValid}
      />

      <FormField
        label="Home Exclusion Radius Override (m)"
        hint="Optional (50–10000 m). Leave blank to use company default."
      >
        <Input
          type="number"
          min={50}
          max={10000}
          value={homeExclusionRadiusM}
          onChange={(e) => setHomeExclusionRadiusM(e.target.value)}
          placeholder="Company default"
        />
      </FormField>

      {!homeGeoValid ? (
        <p
          role="alert"
          className="text-xs font-medium text-rose-700 dark:text-rose-300"
        >
          Home coordinates are invalid. Enter both valid latitude and longitude,
          or clear both before saving.
        </p>
      ) : null}

      <div className="space-y-2 rounded-lg border border-border-default bg-canvas p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-text-primary">
              Reference Photo (AI Selfie Verification)
            </p>
            <p className="text-[11px] text-text-muted">
              Upload a clear JPEG or WebP headshot to verify live punch selfies.
            </p>
          </div>
          <Badge tone={hasReferenceSelfie ? "emerald" : "slate"}>
            {hasReferenceSelfie ? "Configured" : "Not Set"}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border-default bg-surface px-2.5 text-xs font-medium text-text-primary hover:bg-subtle">
            {uploadingRefPhoto ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {uploadingRefPhoto
              ? "Uploading..."
              : hasReferenceSelfie
                ? "Replace Photo"
                : "Upload Photo"}
            <input
              type="file"
              accept="image/jpeg,image/webp"
              className="hidden"
              disabled={uploadingRefPhoto}
              onChange={(e) => void handleReferencePhotoSelected(e)}
            />
          </label>
          {hasReferenceSelfie ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={loadingRefPreview}
              onClick={() => void handleViewReferencePhoto()}
            >
              {loadingRefPreview ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              View Reference
            </Button>
          ) : null}
        </div>
        {refPreviewUrl ? (
          <div className="pt-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={refPreviewUrl}
              alt={`Reference selfie for ${item.employee.full_name}`}
              className="max-h-40 rounded border border-border-default object-contain bg-surface"
            />
          </div>
        ) : null}
      </div>

      <FormFooter
        onCancel={onCancel}
        submitLabel="Save Profile"
        savingLabel="Saving..."
        saving={saving}
        disabled={!homeGeoValid}
      />
    </form>
  );
}

function parseLeaveBalanceInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 365) {
    return null;
  }
  return parsed;
}

function LeaveBalanceRowEditor({
  employeeId,
  year,
  leaveType,
  label,
  defaultQuota,
  balance,
  onSaved,
}: {
  employeeId: string;
  year: number;
  leaveType: LeaveType;
  label: string;
  defaultQuota: number;
  balance: LeaveBalanceRow | null;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [allocatedDays, setAllocatedDays] = React.useState(
    String(balance ? Number(balance.allocated_days) : defaultQuota)
  );
  const [carriedForwardDays, setCarriedForwardDays] = React.useState(
    String(balance ? Number(balance.carried_forward_days) : 0)
  );
  const [usedDays, setUsedDays] = React.useState(
    String(balance ? Number(balance.used_days) : 0)
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const parsedAllocated = parseLeaveBalanceInput(allocatedDays);
  const parsedCarriedForward = parseLeaveBalanceInput(carriedForwardDays);
  const parsedUsed = parseLeaveBalanceInput(usedDays);

  const validationError =
    parsedAllocated === null
      ? "Allocated days must be a number between 0 and 365."
      : parsedCarriedForward === null
        ? "Carried forward days must be a number between 0 and 365."
        : parsedUsed === null
          ? "Used days must be a number between 0 and 365."
          : null;
  const remaining =
    parsedAllocated !== null &&
    parsedCarriedForward !== null &&
    parsedUsed !== null
      ? parsedAllocated + parsedCarriedForward - parsedUsed
      : null;
  const displayedError = error ?? validationError;

  async function handleSave() {
    if (
      parsedAllocated === null ||
      parsedCarriedForward === null ||
      parsedUsed === null
    ) {
      setError(
        validationError ?? "Enter valid numbers between 0 and 365 before saving."
      );
      return;
    }

    const nextRemaining = parsedAllocated + parsedCarriedForward - parsedUsed;
    setSaving(true);
    setError(null);
    try {
      const res = await adjustLeaveBalanceAction({
        employeeId,
        year,
        leaveType,
        allocatedDays: parsedAllocated,
        carriedForwardDays: parsedCarriedForward,
        usedDays: parsedUsed,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: "Leave balance updated",
        description: `${label} (${year}): ${nextRemaining.toFixed(1)} days remaining.`,
      });
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update leave balance."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr className="align-top">
      <td className="py-2.5 pr-3">
        <div className="font-medium text-text-primary">{label}</div>
        {!balance ? (
          <div className="text-[10px] text-text-muted">Using policy default</div>
        ) : null}
        {displayedError ? (
          <div className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">
            {displayedError}
          </div>
        ) : null}
      </td>
      <td className="py-2.5 pr-2">
        <Input
          type="number"
          step="0.5"
          min={0}
          max={365}
          value={allocatedDays}
          aria-label={`${label} allocated days`}
          onChange={(e) => {
            setAllocatedDays(e.target.value);
            if (error) setError(null);
          }}
          className="w-24 font-mono text-xs"
        />
      </td>
      <td className="py-2.5 pr-2">
        <Input
          type="number"
          step="0.5"
          min={0}
          max={365}
          value={carriedForwardDays}
          aria-label={`${label} carried forward days`}
          onChange={(e) => {
            setCarriedForwardDays(e.target.value);
            if (error) setError(null);
          }}
          className="w-24 font-mono text-xs"
        />
      </td>
      <td className="py-2.5 pr-2">
        <Input
          type="number"
          step="0.5"
          min={0}
          max={365}
          value={usedDays}
          aria-label={`${label} used days`}
          onChange={(e) => {
            setUsedDays(e.target.value);
            if (error) setError(null);
          }}
          className="w-24 font-mono text-xs"
        />
      </td>
      <td className="py-2.5 pr-3 font-mono font-semibold">
        {remaining === null ? (
          <span className="text-text-muted">—</span>
        ) : (
          <span
            className={
              remaining < 0
                ? "text-rose-700 dark:text-rose-300"
                : "text-text-primary"
            }
          >
            {remaining.toFixed(1)}
          </span>
        )}
      </td>
      <td className="py-2.5 text-right">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={saving || validationError !== null}
          onClick={() => void handleSave()}
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          Save
        </Button>
      </td>
    </tr>
  );
}

export function AttendanceSetupPanel({
  policy,
  holidays,
  employeeProfiles,
  balanceEmployeeId,
  balanceYear,
  selectedEmployeeBalances,
  isBalanceLoading,
  onSelectBalanceTarget,
  onDataChanged,
}: AttendanceSetupPanelProps) {
  const [empSearch, setEmpSearch] = React.useState("");
  const [editingEmployee, setEditingEmployee] =
    React.useState<AdminEmployeeProfileView | null>(null);

  const filteredProfiles = React.useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employeeProfiles;
    return employeeProfiles.filter(
      (item) =>
        item.employee.full_name.toLowerCase().includes(q) ||
        item.employee.employee_code.toLowerCase().includes(q) ||
        item.employee.designation.toLowerCase().includes(q)
    );
  }, [employeeProfiles, empSearch]);

  const balanceByType = React.useMemo(() => {
    const map = new Map<LeaveType, LeaveBalanceRow>();
    for (const row of selectedEmployeeBalances) {
      map.set(row.leave_type, row);
    }
    return map;
  }, [selectedEmployeeBalances]);

  const yearOptions = React.useMemo(() => {
    const base = new Date().getUTCFullYear();
    const list = new Set<number>([
      base - 1,
      base,
      base + 1,
      base + 2,
      balanceYear,
    ]);
    return Array.from(list).sort((a, b) => a - b);
  }, [balanceYear]);

  return (
    <div className="space-y-6">
      <PolicyFormSection
        key={policy.updated_at || "default-policy"}
        policy={policy}
        onSaved={onDataChanged}
      />

      <HolidaysSection holidays={holidays} onChanged={onDataChanged} />

      {/* Employee Home Geofence Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-text-muted" />
            Employee Home Geofences & Joining Dates
          </CardTitle>
          <div className="relative w-full sm:w-60">
            <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-text-muted sm:top-2.5" />
            <Input
              value={empSearch}
              onChange={(e) => setEmpSearch(e.target.value)}
              placeholder="Search employees..."
              className="pl-8"
            />
          </div>
        </CardHeader>
        <CardContent>
          {filteredProfiles.length === 0 ? (
            <p className="py-4 text-center text-xs text-text-muted">
              No matching active employees found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-default text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                  <tr>
                    <th className="py-2 pr-3">Employee</th>
                    <th className="py-2 pr-3">Joining Date</th>
                    <th className="py-2 pr-3">Home Pin</th>
                    <th className="py-2 pr-3">Reference Photo</th>
                    <th className="py-2 pr-3">Radius Override</th>
                    <th className="py-2 pr-3">Mode Override</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {filteredProfiles.map((item) => {
                    const p = item.profile;
                    const hasHomePin = p?.home_lat != null && p?.home_lng != null;
                    return (
                      <tr key={item.employee.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-text-primary">
                            {item.employee.full_name}
                          </div>
                          <div className="font-mono text-[10px] text-text-muted">
                            {item.employee.employee_code} ·{" "}
                            {item.employee.designation}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-text-secondary">
                          {p?.joining_date ?? "—"}
                        </td>
                        <td className="py-2.5 pr-3">
                          {hasHomePin ? (
                            <Badge tone="emerald">Pinned</Badge>
                          ) : (
                            <Badge tone="amber">Missing</Badge>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          {p?.reference_selfie_path ? (
                            <Badge tone="emerald">Set</Badge>
                          ) : (
                            <Badge tone="slate">Missing</Badge>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-text-secondary">
                          {p?.home_exclusion_radius_m != null
                            ? `${p.home_exclusion_radius_m} m`
                            : `Default (${policy.default_home_exclusion_radius_m} m)`}
                        </td>
                        <td className="py-2.5 pr-3 text-text-secondary">
                          {p?.attendance_mode
                            ? p.attendance_mode.replace(/_/g, " ")
                            : "Default"}
                        </td>
                        <td className="py-2.5 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => setEditingEmployee(item)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Calendar-Year Leave Balance Override Editor */}
      <Card>
        <CardHeader>
          <CardTitle>
            Calendar-Year Leave Balance Overrides (Jan–Dec {balanceYear})
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={balanceEmployeeId}
              aria-label="Employee for leave balance override"
              onChange={(e) =>
                onSelectBalanceTarget(e.target.value, balanceYear)
              }
              className="w-56"
            >
              {employeeProfiles.map((item) => (
                <option key={item.employee.id} value={item.employee.id}>
                  {item.employee.full_name} ({item.employee.employee_code})
                </option>
              ))}
            </Select>
            <Select
              value={String(balanceYear)}
              aria-label="Calendar year for leave balance override"
              onChange={(e) =>
                onSelectBalanceTarget(balanceEmployeeId, Number(e.target.value))
              }
              className="w-28 font-mono"
            >
              {yearOptions.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </Select>
            {isBalanceLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-text-muted" />
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {!balanceEmployeeId ? (
            <p className="py-4 text-center text-xs text-text-muted">
              Select an employee to adjust leave balances.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-default text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                  <tr>
                    <th className="py-2 pr-3">Leave Type</th>
                    <th className="py-2 pr-2">Allocated</th>
                    <th className="py-2 pr-2">Carried Forward</th>
                    <th className="py-2 pr-2">Used</th>
                    <th className="py-2 pr-3">Remaining</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {EDITABLE_LEAVE_TYPES.map((lt) => {
                    const row = balanceByType.get(lt.type) ?? null;
                    const defaultQuota = Number(
                      policy.default_annual_leave_quota?.[lt.type] ?? 0
                    );
                    return (
                      <LeaveBalanceRowEditor
                        key={`${balanceEmployeeId}-${balanceYear}-${lt.type}-${row?.updated_at ?? "new"}`}
                        employeeId={balanceEmployeeId}
                        year={balanceYear}
                        leaveType={lt.type}
                        label={lt.label}
                        defaultQuota={defaultQuota}
                        balance={row}
                        onSaved={onDataChanged}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(editingEmployee)}
        onClose={() => setEditingEmployee(null)}
        maxWidthClass="max-w-xl"
        title={
          editingEmployee
            ? `Attendance Profile · ${editingEmployee.employee.full_name}`
            : "Attendance Profile"
        }
        description={
          editingEmployee
            ? `${editingEmployee.employee.employee_code} · ${editingEmployee.employee.designation}`
            : undefined
        }
      >
        {editingEmployee ? (
          <EmployeeGeofenceEditForm
            key={`${editingEmployee.employee.id}-${editingEmployee.profile?.updated_at ?? "new"}`}
            item={editingEmployee}
            onSaved={() => {
              setEditingEmployee(null);
              onDataChanged();
            }}
            onCancel={() => setEditingEmployee(null)}
          />
        ) : null}
      </Dialog>
    </div>
  );
}
