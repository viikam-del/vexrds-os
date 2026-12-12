import { z } from "zod";

export const createTaskSchema = z.object({
  title: z.string().trim().min(2, "Task title is required").max(180),
  description: z.string().trim().max(4000).optional().default(""),
  ownerId: z.string().uuid(),
  supportingEmployeeIds: z.array(z.string().uuid()).default([]),
  dueAt: z.string().datetime({ offset: true }).nullable().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  status: z
    .enum(["todo", "in_progress", "blocked", "done", "cancelled"])
    .default("todo"),
  entityType: z
    .enum(["customer", "lead", "opportunity", "ticket", "machine", "internal"])
    .default("internal"),
  entityId: z.string().uuid().nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
});

export const updateTaskSchema = createTaskSchema.extend({
  taskId: z.string().uuid(),
});
