import { z } from "zod";

function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format")
  .refine(isValidIsoCalendarDate, "Enter a valid calendar date");

const latSchema = z
  .number()
  .finite()
  .min(-90, "Latitude must be between -90 and 90")
  .max(90, "Latitude must be between -90 and 90");

const lngSchema = z
  .number()
  .finite()
  .min(-180, "Longitude must be between -180 and 180")
  .max(180, "Longitude must be between -180 and 180");

const attendanceModeSchema = z.enum([
  "home_exclusion_only",
  "office_and_home",
  "office_only",
  "unrestricted",
]);

const attendanceStatusSchema = z.enum([
  "present",
  "half_day",
  "absent",
  "paid_leave",
  "unpaid_leave",
  "holiday",
  "week_off",
]);

const leaveTypeSchema = z.enum([
  "casual",
  "sick",
  "earned",
  "unpaid",
  "comp_off",
]);

const leavePortionSchema = z.enum([
  "none",
  "full",
  "first_half",
  "second_half",
]);

const leavePayTypeSchema = z.enum(["paid", "unpaid"]);

export const punchCheckpointSchema = z.object({
  checkpointType: z.enum([
    "check_in",
    "travel_start",
    "stop_arrive",
    "stop_leave",
    "check_out",
    "manual_ping",
  ]),
  source: z
    .enum(["pwa_manual", "visit_sync", "native_bg"])
    .optional()
    .default("pwa_manual"),
  capturedAt: z.string().datetime({ offset: true }).optional(),
  lat: latSchema,
  lng: lngSchema,
  accuracyM: z.number().finite().min(0).max(50000).nullable().optional(),
  serviceVisitId: z.string().uuid().nullable().optional(),
  calendarEventId: z.string().uuid().nullable().optional(),
  label: z.string().trim().max(180).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  clientSyncId: z.string().trim().min(1).max(128).nullable().optional(),
});

export const updatePolicySchema = z
  .object({
    rolloutDate: isoDateSchema,
    officeName: z.string().trim().max(180).nullable().optional(),
    officeAddress: z.string().trim().max(500).nullable().optional(),
    officeLat: latSchema.nullable().optional(),
    officeLng: lngSchema.nullable().optional(),
    officeRadiusM: z.number().int().min(20).max(5000).default(200),
    defaultHomeExclusionRadiusM: z
      .number()
      .int()
      .min(50)
      .max(10000)
      .default(300),
    defaultAttendanceMode: attendanceModeSchema.default("home_exclusion_only"),
    shiftGraceMinutes: z.number().int().min(0).max(180).default(15),
    halfDayThresholdMinutes: z.number().int().min(60).max(720).default(240),
    fullDayThresholdMinutes: z.number().int().min(120).max(960).default(420),
    unknownStopThresholdMinutes: z.number().int().min(5).max(240).default(15),
    maxGpsAccuracyM: z.number().int().min(20).max(2000).default(250),
    requireSelfieOnPunch: z.boolean().default(true),
    defaultAnnualLeaveQuota: z
      .record(
        z.string().trim().min(1).max(40),
        z.number().finite().min(0).max(365)
      )
      .default({ casual: 12, sick: 6, earned: 12 }),
  })
  .refine(
    (data) => (data.officeLat != null) === (data.officeLng != null),
    {
      message: "Provide both office latitude and longitude, or leave both empty.",
      path: ["officeLng"],
    }
  )
  .refine(
    (data) => data.fullDayThresholdMinutes >= data.halfDayThresholdMinutes,
    {
      message:
        "Full-day threshold must be greater than or equal to half-day threshold.",
      path: ["fullDayThresholdMinutes"],
    }
  );

export const upsertEmployeeProfileSchema = z
  .object({
    employeeId: z.string().uuid(),
    joiningDate: isoDateSchema.nullable().optional(),
    homeAddress: z.string().trim().max(500).nullable().optional(),
    homeLat: latSchema.nullable().optional(),
    homeLng: lngSchema.nullable().optional(),
    homeExclusionRadiusM: z
      .number()
      .int()
      .min(50)
      .max(10000)
      .nullable()
      .optional(),
    attendanceMode: attendanceModeSchema.nullable().optional(),
  })
  .refine((data) => (data.homeLat != null) === (data.homeLng != null), {
    message: "Provide both home latitude and longitude, or leave both empty.",
    path: ["homeLng"],
  });

export const manualOverrideSchema = z
  .object({
    employeeId: z.string().uuid(),
    attendanceDate: isoDateSchema,
    status: attendanceStatusSchema,
    isLate: z.boolean().optional(),
    isFieldDuty: z.boolean().optional(),
    leavePortion: leavePortionSchema.optional(),
    leavePayType: leavePayTypeSchema.nullable().optional(),
    checkInAt: z.string().datetime({ offset: true }).nullable().optional(),
    checkOutAt: z.string().datetime({ offset: true }).nullable().optional(),
    overrideReason: z
      .string()
      .trim()
      .min(5, "Override reason must be at least 5 characters")
      .max(1000),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (data) => {
      if (!data.checkInAt || !data.checkOutAt) return true;
      return Date.parse(data.checkOutAt) >= Date.parse(data.checkInAt);
    },
    {
      message: "Check-out time cannot be earlier than check-in time.",
      path: ["checkOutAt"],
    }
  );

export const createHolidaySchema = z.object({
  holidayDate: isoDateSchema,
  name: z.string().trim().min(2, "Holiday name is required").max(160),
  holidayType: z.enum(["public", "optional", "company"]).default("public"),
  isActive: z.boolean().default(true),
});

export const createLeaveRequestSchema = z
  .object({
    leaveType: leaveTypeSchema,
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    isHalfDay: z.boolean().default(false),
    halfDayPeriod: z
      .enum(["first_half", "second_half"])
      .nullable()
      .optional(),
    reason: z
      .string()
      .trim()
      .min(5, "Please provide a reason for leave")
      .max(1000),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: "End date cannot be earlier than start date.",
    path: ["endDate"],
  })
  .refine((data) => !data.isHalfDay || data.startDate === data.endDate, {
    message: "Half-day leave must start and end on the same date.",
    path: ["endDate"],
  })
  .refine((data) => !data.isHalfDay || data.halfDayPeriod != null, {
    message: "Select first half or second half for a half-day leave.",
    path: ["halfDayPeriod"],
  })
  .refine((data) => data.isHalfDay || data.halfDayPeriod == null, {
    message: "Half-day period can only be set for a half-day leave.",
    path: ["halfDayPeriod"],
  });

export const decideLeaveSchema = z.object({
  leaveRequestId: z.string().uuid(),
  decision: z.enum(["approved", "rejected", "cancelled"]),
  decisionNote: z.string().trim().max(1000).optional().default(""),
});

export const createRegularizationSchema = z
  .object({
    attendanceDate: isoDateSchema,
    requestedStatus: attendanceStatusSchema.optional().default("present"),
    isLate: z.boolean().optional(),
    isFieldDuty: z.boolean().optional(),
    leavePortion: leavePortionSchema.optional(),
    leavePayType: leavePayTypeSchema.nullable().optional(),
    checkInAt: z.string().datetime({ offset: true }).nullable().optional(),
    checkOutAt: z.string().datetime({ offset: true }).nullable().optional(),
    reason: z
      .string()
      .trim()
      .min(5, "Please explain why regularization is needed")
      .max(1000),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (data) => {
      if (!data.checkInAt || !data.checkOutAt) return true;
      return Date.parse(data.checkOutAt) >= Date.parse(data.checkInAt);
    },
    {
      message: "Check-out time cannot be earlier than check-in time.",
      path: ["checkOutAt"],
    }
  );

export const adjustLeaveBalanceSchema = z.object({
  employeeId: z.string().uuid(),
  year: z.number().int().min(2000).max(2100),
  leaveType: leaveTypeSchema,
  allocatedDays: z.number().finite().min(0).max(365),
  carriedForwardDays: z.number().finite().min(0).max(365).default(0),
  usedDays: z.number().finite().min(0).max(365).optional(),
});

export const pinCustomerLocationSchema = z.object({
  locationId: z.string().uuid(),
  lat: latSchema,
  lng: lngSchema,
  geoSource: z
    .enum(["manual", "gps_capture", "map_link", "geocoded"])
    .default("gps_capture"),
});

export const decideCompOffSchema = z.object({
  attendanceDayId: z.string().uuid(),
  decision: z.enum(["approve", "dismiss"]),
  creditDays: z.union([z.literal(0.5), z.literal(1)]).optional(),
  note: z.string().trim().max(500).optional(),
});
