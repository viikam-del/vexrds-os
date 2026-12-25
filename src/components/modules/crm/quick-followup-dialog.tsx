"use client";

import * as React from "react";
import { createFollowUpAction } from "@/modules/crm/actions";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormChipGroup,
  FormField,
  FormFooter,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import {
  FOLLOWUP_PRESET_CHIPS,
  getRelativeDatePreset,
} from "@/lib/form-presets";

export function QuickFollowUpDialog({
  dialogTitle,
  defaultTitle,
  assignedTo,
  priority = "medium",
  customerId = null,
  leadId = null,
  opportunityId = null,
  onClose,
  onSaved,
}: {
  dialogTitle: string;
  defaultTitle: string;
  assignedTo: string;
  priority?: "low" | "medium" | "high" | "urgent";
  customerId?: string | null;
  leadId?: string | null;
  opportunityId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = React.useState(defaultTitle);
  const [dueLocal, setDueLocal] = React.useState(
    () => getRelativeDatePreset(1, 11, 0).dateTime
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createFollowUpAction({
      title,
      customerId,
      leadId,
      opportunityId,
      assignedTo,
      dueAt: new Date(dueLocal).toISOString(),
      priority,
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
      title={dialogTitle}
      description="Appears on Central Calendar and your Follow-ups queue."
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />
        <FormChipGroup
          label="Action Presets"
          items={FOLLOWUP_PRESET_CHIPS}
          selectedValue={title}
          onSelect={setTitle}
        />
        <FormField label="Reminder Title" required>
          <Input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </FormField>
        <FormChipGroup
          label="Quick Time"
          items={[
            { label: "Today 5:00 PM", value: getRelativeDatePreset(0, 17, 0).dateTime },
            { label: "Tomorrow 11:00 AM", value: getRelativeDatePreset(1, 11, 0).dateTime },
            { label: "+3 Days", value: getRelativeDatePreset(3, 11, 0).dateTime },
            { label: "+1 Week", value: getRelativeDatePreset(7, 11, 0).dateTime },
          ]}
          selectedValue={dueLocal}
          onSelect={setDueLocal}
        />
        <FormField label="Due Date & Time" required>
          <Input
            type="datetime-local"
            required
            value={dueLocal}
            onChange={(e) => setDueLocal(e.target.value)}
          />
        </FormField>
        <FormFooter
          onCancel={onClose}
          saving={saving}
          submitLabel="Set Reminder"
        />
      </form>
    </Dialog>
  );
}
