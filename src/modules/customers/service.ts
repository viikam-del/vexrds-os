import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { logActivity, listCustomerActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { listEntityComments } from "@/core/comments/comments-service";
import { createServerSupabaseClient } from "@/core/db/server";
import { generateNextScopedCode } from "@/core/db/code-generator";
import type {
  AmcContractRow,
  CustomerContactRow,
  CustomerLocationRow,
  CustomerRow,
} from "@/core/db/types";
import { DuplicateError, NotFoundError } from "@/core/errors/app-error";
import { listEntityAttachments } from "@/core/files/storage-service";
import {
  findPotentialDuplicateMatches,
  type DuplicateCandidateInput,
  type DuplicateMatch,
  type ExistingCustomerRecord,
} from "./duplicate-check";
import type { z } from "zod";
import type {
  createCustomerSchema,
  customerContactSchema,
  customerLocationSchema,
  updateCustomerLocationSchema,
  updateCustomerSchema,
} from "./schemas";

export interface CustomerListItem extends CustomerRow {
  relationship_manager: { id: string; full_name: string } | null;
  contacts_count?: number;
  locations_count?: number;
}

export async function listCustomers(
  ctx: AuthContext,
  filters?: { search?: string; status?: string; category?: string }
): Promise<CustomerListItem[]> {
  requirePermission(ctx, "customers", "view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("customers")
    .select(
      `
      *,
      relationship_manager:employees!customers_relationship_manager_id_fkey (id, full_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status);
  }
  if (filters?.category && filters.category !== "all") {
    query = query.eq("category", filters.category);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    const pattern = `%${q}%`;
    query = query.or(
      `business_name.ilike.${pattern},customer_code.ilike.${pattern},primary_phone.ilike.${pattern},primary_email.ilike.${pattern}`
    );
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load customers: ${error.message}`);
  }
  return (data ?? []) as unknown as CustomerListItem[];
}

export async function checkCustomerDuplicates(
  ctx: AuthContext,
  candidate: DuplicateCandidateInput,
  excludeCustomerId?: string
): Promise<DuplicateMatch[]> {
  requirePermission(ctx, "customers", "view");
  const supabase = await createServerSupabaseClient();

  const [customersRes, contactsRes] = await Promise.all([
    supabase
      .from("customers")
      .select("id, customer_code, business_name, primary_phone, primary_email, status")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("customer_contacts")
      .select("customer_id, phones, emails")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
  ]);

  if (customersRes.error) {
    throw new Error(`Duplicate check failed: ${customersRes.error.message}`);
  }

  const contactMap = new Map<string, { phones: string[]; emails: string[] }>();
  for (const c of contactsRes.data ?? []) {
    const existing = contactMap.get(c.customer_id) ?? { phones: [], emails: [] };
    existing.phones.push(...(c.phones ?? []));
    existing.emails.push(...(c.emails ?? []));
    contactMap.set(c.customer_id, existing);
  }

  const records: ExistingCustomerRecord[] = (customersRes.data ?? [])
    .filter((row) => row.id !== excludeCustomerId)
    .map((row) => {
      const contactInfo = contactMap.get(row.id);
      return {
        ...row,
        contactPhones: contactInfo?.phones ?? [],
        contactEmails: contactInfo?.emails ?? [],
      };
    });

  return findPotentialDuplicateMatches(candidate, records);
}

async function generateCustomerCode(companyId: string): Promise<string> {
  const supabase = await createServerSupabaseClient();
  return generateNextScopedCode(supabase, {
    table: "customers",
    column: "customer_code",
    companyId,
    prefix: "CUST",
    padLength: 4,
  });
}

export async function createCustomer(
  ctx: AuthContext,
  input: z.infer<typeof createCustomerSchema>
): Promise<CustomerRow> {
  requirePermission(ctx, "customers", "create");

  if (!input.confirmNotDuplicate) {
    const matches = await checkCustomerDuplicates(ctx, {
      businessName: input.businessName,
      primaryPhone: input.primaryPhone,
      primaryEmail: input.primaryEmail,
    });
    if (matches.length > 0) {
      throw new DuplicateError(
        `Potential duplicate customer found (${matches[0].businessName}). Review matches or confirm distinct customer.`,
        { matches }
      );
    }
  }

  const supabase = await createServerSupabaseClient();
  const customerCode = await generateCustomerCode(ctx.company.id);

  const { data: created, error } = await supabase
    .from("customers")
    .insert({
      company_id: ctx.company.id,
      customer_code: customerCode,
      business_name: input.businessName,
      category: input.category,
      status: input.status,
      relationship_manager_id: input.relationshipManagerId ?? null,
      primary_phone: input.primaryPhone || null,
      primary_email: input.primaryEmail || null,
      gst_tax_id: input.gstTaxId || null,
      billing_address: input.billingAddress ?? {},
      shipping_address: input.shippingAddress ?? {},
      notes: input.notes || null,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<CustomerRow>();

  if (error || !created) {
    throw new Error(`Failed to create customer: ${error?.message ?? "Unknown error"}`);
  }

  // Create initial primary contact if provided
  if (input.primaryContactName?.trim()) {
    await supabase.from("customer_contacts").insert({
      company_id: ctx.company.id,
      customer_id: created.id,
      full_name: input.primaryContactName.trim(),
      designation: input.primaryContactDesignation || null,
      phones: input.primaryPhone ? [input.primaryPhone] : [],
      emails: input.primaryEmail ? [input.primaryEmail] : [],
      is_primary: true,
      created_by: ctx.employee.id,
    });
  }

  // Create initial primary location if billing address has city or line1
  const initialCity = input.billingAddress?.city?.trim() ?? "";
  const initialLine1 = input.billingAddress?.line1?.trim() ?? "";
  if (initialCity || initialLine1) {
    await supabase.from("customer_locations").insert({
      company_id: ctx.company.id,
      customer_id: created.id,
      location_name: "Head Office / Primary Site",
      address_line1: initialLine1 || initialCity,
      address_line2: input.billingAddress?.line2 || null,
      city: initialCity || initialLine1,
      state: input.billingAddress?.state || null,
      postal_code: input.billingAddress?.postalCode || null,
      country: input.billingAddress?.country || "India",
      is_primary: true,
      created_by: ctx.employee.id,
    });
  }

  await Promise.all([
    logActivity(ctx, {
      action: "customer.created",
      summary: `Created customer ${created.business_name} (${created.customer_code})`,
      entityType: "customer",
      entityId: created.id,
      customerId: created.id,
    }),
    writeAuditLog(ctx, {
      action: "customer.created",
      entityType: "customer",
      entityId: created.id,
      newValues: {
        customer_code: created.customer_code,
        business_name: created.business_name,
        status: created.status,
      },
    }),
  ]);

  return created;
}

export async function updateCustomer(
  ctx: AuthContext,
  customerId: string,
  input: z.infer<typeof updateCustomerSchema>
): Promise<CustomerRow> {
  requirePermission(ctx, "customers", "edit");
  const supabase = await createServerSupabaseClient();

  const { data: existing } = await supabase
    .from("customers")
    .select("*")
    .eq("id", customerId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<CustomerRow>();

  if (!existing) {
    throw new NotFoundError("Customer");
  }

  const { data: updated, error } = await supabase
    .from("customers")
    .update({
      business_name: input.businessName,
      category: input.category,
      status: input.status,
      relationship_manager_id: input.relationshipManagerId ?? null,
      primary_phone: input.primaryPhone || null,
      primary_email: input.primaryEmail || null,
      gst_tax_id: input.gstTaxId || null,
      billing_address: input.billingAddress ?? existing.billing_address,
      shipping_address: input.shippingAddress ?? existing.shipping_address,
      notes: input.notes ?? existing.notes,
      updated_by: ctx.employee.id,
    })
    .eq("id", customerId)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<CustomerRow>();

  if (error || !updated) {
    throw new Error(`Failed to update customer: ${error?.message ?? "Unknown error"}`);
  }

  await Promise.all([
    logActivity(ctx, {
      action: "customer.updated",
      summary: `Updated customer profile for ${updated.business_name}`,
      entityType: "customer",
      entityId: updated.id,
      customerId: updated.id,
    }),
    writeAuditLog(ctx, {
      action: "customer.updated",
      entityType: "customer",
      entityId: updated.id,
      previousValues: {
        business_name: existing.business_name,
        status: existing.status,
        relationship_manager_id: existing.relationship_manager_id,
      },
      newValues: {
        business_name: updated.business_name,
        status: updated.status,
        relationship_manager_id: updated.relationship_manager_id,
      },
    }),
  ]);

  return updated;
}

export async function archiveCustomer(
  ctx: AuthContext,
  customerId: string
): Promise<void> {
  requirePermission(ctx, "customers", "delete");
  const supabase = await createServerSupabaseClient();

  const { data: existing } = await supabase
    .from("customers")
    .select("id, business_name, customer_code")
    .eq("id", customerId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError("Customer");
  }

  const { error } = await supabase
    .from("customers")
    .update({
      deleted_at: new Date().toISOString(),
      status: "archived",
      updated_by: ctx.employee.id,
    })
    .eq("id", customerId)
    .eq("company_id", ctx.company.id);

  if (error) {
    throw new Error(`Failed to archive customer: ${error.message}`);
  }

  await writeAuditLog(ctx, {
    action: "customer.archived",
    entityType: "customer",
    entityId: customerId,
    previousValues: { status: "active" },
    newValues: { status: "archived" },
  });
}

export async function getCustomer360(ctx: AuthContext, customerId: string) {
  requirePermission(ctx, "customers", "view");
  const supabase = await createServerSupabaseClient();

  const { data: customer, error } = await supabase
    .from("customers")
    .select(
      `
      *,
      relationship_manager:employees!customers_relationship_manager_id_fkey (id, full_name, designation, email, phone)
    `
    )
    .eq("id", customerId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !customer) {
    throw new NotFoundError("Customer");
  }

  const [
    contactsRes,
    locationsRes,
    tasksRes,
    eventsRes,
    oppsRes,
    interactionsRes,
    followUpsRes,
    serviceTicketsRes,
    machinesRes,
    amcRes,
    attachments,
    comments,
    activity,
  ] = await Promise.all([
    supabase
      .from("customer_contacts")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase
      .from("customer_locations")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase
      .from("tasks")
      .select(
        "id, title, status, priority, due_at, owner:employees!tasks_owner_id_fkey (id, full_name)"
      )
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(25),
    supabase
      .from("calendar_events")
      .select(
        "id, title, category_code, start_at, end_at, status, primary_employee:employees!calendar_events_primary_employee_id_fkey (id, full_name)"
      )
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("start_at", { ascending: false })
      .limit(20),
    supabase
      .from("sales_opportunities")
      .select(
        "id, opportunity_code, title, stage_code, estimated_value, currency, owner:employees!sales_opportunities_owner_id_fkey (id, full_name)"
      )
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(20),
    supabase
      .from("customer_interactions")
      .select(
        "id, interaction_type, summary, details, occurred_at, employee:employees!customer_interactions_employee_id_fkey (id, full_name)"
      )
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .order("occurred_at", { ascending: false })
      .limit(25),
    supabase
      .from("follow_ups")
      .select(
        "id, title, status, due_at, priority, assignee:employees!follow_ups_assigned_to_fkey (id, full_name)"
      )
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("due_at", { ascending: true })
      .limit(20),
    supabase
      .from("service_tickets")
      .select(
        "id, ticket_number, service_category_code, priority, status_code, reported_at, machine_serial_snapshot, primary_engineer:employees!service_tickets_primary_engineer_id_fkey (id, full_name)"
      )
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("reported_at", { ascending: false })
      .limit(20),
    supabase
      .from("machine_instances")
      .select(
        "id, machine_code, brand, model_name, serial_number, operational_status, warranty_end_date, installation_date"
      )
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(25),
    supabase
      .from("amc_contracts")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("end_date", { ascending: false })
      .limit(20),
    listEntityAttachments(ctx.company.id, "customer", customerId),
    listEntityComments(ctx.company.id, "customer", customerId),
    listCustomerActivity(ctx.company.id, customerId),
  ]);

  return {
    customer: customer as CustomerRow & {
      relationship_manager: {
        id: string;
        full_name: string;
        designation: string;
        email: string;
        phone: string | null;
      } | null;
    },
    contacts: (contactsRes.data ?? []) as CustomerContactRow[],
    locations: (locationsRes.data ?? []) as CustomerLocationRow[],
    tasks: (tasksRes.data ?? []) as unknown as Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      due_at: string | null;
      owner: { id: string; full_name: string } | null;
    }>,
    events: (eventsRes.data ?? []) as unknown as Array<{
      id: string;
      title: string;
      category_code: string;
      start_at: string;
      end_at: string;
      status: string;
      primary_employee: { id: string; full_name: string } | null;
    }>,
    opportunities: (oppsRes.data ?? []) as unknown as Array<{
      id: string;
      opportunity_code: string;
      title: string;
      stage_code: string;
      estimated_value: number;
      currency: string;
      owner: { id: string; full_name: string } | null;
    }>,
    interactions: (interactionsRes.data ?? []) as unknown as Array<{
      id: string;
      interaction_type: string;
      summary: string;
      details: string | null;
      occurred_at: string;
      employee: { id: string; full_name: string } | null;
    }>,
    followUps: (followUpsRes.data ?? []) as unknown as Array<{
      id: string;
      title: string;
      status: string;
      due_at: string;
      priority: string;
      assignee: { id: string; full_name: string } | null;
    }>,
    serviceTickets: (serviceTicketsRes.data ?? []) as unknown as Array<{
      id: string;
      ticket_number: string;
      service_category_code: string;
      priority: string;
      status_code: string;
      reported_at: string;
      machine_serial_snapshot: string | null;
      primary_engineer: { id: string; full_name: string } | null;
    }>,
    machines: (machinesRes.data ?? []) as Array<{
      id: string;
      machine_code: string;
      brand: string;
      model_name: string;
      serial_number: string | null;
      operational_status: string;
      warranty_end_date: string | null;
      installation_date: string | null;
    }>,
    amcContracts: (amcRes.data ?? []) as AmcContractRow[],
    attachments,
    comments,
    activity,
  };
}

export async function addCustomerContact(
  ctx: AuthContext,
  input: z.infer<typeof customerContactSchema>
): Promise<CustomerContactRow> {
  requirePermission(ctx, "customers", "edit");
  const supabase = await createServerSupabaseClient();

  if (input.isPrimary) {
    await supabase
      .from("customer_contacts")
      .update({ is_primary: false })
      .eq("company_id", ctx.company.id)
      .eq("customer_id", input.customerId);
  }

  const { data, error } = await supabase
    .from("customer_contacts")
    .insert({
      company_id: ctx.company.id,
      customer_id: input.customerId,
      full_name: input.fullName,
      designation: input.designation || null,
      department: input.department || null,
      phones: input.phones,
      emails: input.emails,
      is_primary: input.isPrimary,
      notes: input.notes || null,
      created_by: ctx.employee.id,
    })
    .select("*")
    .single<CustomerContactRow>();

  if (error || !data) {
    throw new Error(`Failed to add contact: ${error?.message ?? "Unknown error"}`);
  }

  await logActivity(ctx, {
    action: "customer.contact_added",
    summary: `Added contact ${data.full_name}`,
    entityType: "customer",
    entityId: input.customerId,
    customerId: input.customerId,
  });

  return data;
}

export async function addCustomerLocation(
  ctx: AuthContext,
  input: z.infer<typeof customerLocationSchema>
): Promise<CustomerLocationRow> {
  requirePermission(ctx, "customers", "edit");
  const supabase = await createServerSupabaseClient();

  if (input.isPrimary) {
    await supabase
      .from("customer_locations")
      .update({ is_primary: false })
      .eq("company_id", ctx.company.id)
      .eq("customer_id", input.customerId);
  }

  const hasCoords = input.lat != null && input.lng != null;
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from("customer_locations")
    .insert({
      company_id: ctx.company.id,
      customer_id: input.customerId,
      location_name: input.locationName,
      address_line1: input.addressLine1,
      address_line2: input.addressLine2 || null,
      city: input.city,
      state: input.state || null,
      postal_code: input.postalCode || null,
      country: input.country,
      site_contact_id: input.siteContactId ?? null,
      is_primary: input.isPrimary,
      notes: input.notes || null,
      lat: hasCoords ? input.lat : null,
      lng: hasCoords ? input.lng : null,
      geofence_radius_m: input.geofenceRadiusM ?? 150,
      geo_source: hasCoords ? (input.geoSource ?? "manual") : null,
      geo_updated_at: hasCoords ? nowIso : null,
      created_by: ctx.employee.id,
    })
    .select("*")
    .single<CustomerLocationRow>();

  if (error || !data) {
    throw new Error(`Failed to add location: ${error?.message ?? "Unknown error"}`);
  }

  await logActivity(ctx, {
    action: "customer.location_added",
    summary: `Added site location ${data.location_name} (${data.city})`,
    entityType: "customer",
    entityId: input.customerId,
    customerId: input.customerId,
  });

  return data;
}

export async function updateCustomerLocation(
  ctx: AuthContext,
  input: z.infer<typeof updateCustomerLocationSchema>
): Promise<CustomerLocationRow> {
  requirePermission(ctx, "customers", "edit");
  const supabase = await createServerSupabaseClient();

  const { data: existing, error: fetchError } = await supabase
    .from("customer_locations")
    .select("*")
    .eq("id", input.locationId)
    .eq("company_id", ctx.company.id)
    .eq("customer_id", input.customerId)
    .is("deleted_at", null)
    .maybeSingle<CustomerLocationRow>();

  if (fetchError) {
    throw new Error(`Failed to load location: ${fetchError.message}`);
  }
  if (!existing) {
    throw new NotFoundError("Customer location");
  }

  if (input.isPrimary) {
    await supabase
      .from("customer_locations")
      .update({ is_primary: false })
      .eq("company_id", ctx.company.id)
      .eq("customer_id", input.customerId)
      .neq("id", input.locationId);
  }

  const coordsProvided = input.lat !== undefined || input.lng !== undefined;
  const nextLat = coordsProvided ? (input.lat ?? null) : (existing.lat ?? null);
  const nextLng = coordsProvided ? (input.lng ?? null) : (existing.lng ?? null);
  const hasCoords = nextLat != null && nextLng != null;
  const coordsChanged =
    (existing.lat ?? null) !== nextLat || (existing.lng ?? null) !== nextLng;
  const nextGeoSource = hasCoords
    ? input.geoSource ??
      (coordsProvided && coordsChanged
        ? "manual"
        : (existing.geo_source ?? "manual"))
    : null;
  const nextGeoUpdatedAt = !hasCoords
    ? null
    : coordsChanged || !existing.geo_updated_at
      ? new Date().toISOString()
      : existing.geo_updated_at;
  const nextRadius =
    input.geofenceRadiusM ?? existing.geofence_radius_m ?? 150;

  const { data: updated, error } = await supabase
    .from("customer_locations")
    .update({
      location_name: input.locationName,
      address_line1: input.addressLine1,
      address_line2: input.addressLine2 || null,
      city: input.city,
      state: input.state || null,
      postal_code: input.postalCode || null,
      country: input.country,
      site_contact_id: input.siteContactId ?? null,
      is_primary: input.isPrimary,
      notes: input.notes || null,
      lat: nextLat,
      lng: nextLng,
      geofence_radius_m: nextRadius,
      geo_source: nextGeoSource,
      geo_updated_at: nextGeoUpdatedAt,
    })
    .eq("id", input.locationId)
    .eq("company_id", ctx.company.id)
    .eq("customer_id", input.customerId)
    .select("*")
    .single<CustomerLocationRow>();

  if (error || !updated) {
    throw new Error(
      `Failed to update location: ${error?.message ?? "Unknown error"}`
    );
  }

  await Promise.all([
    logActivity(ctx, {
      action: "customer.location_updated",
      summary: `Updated site location ${updated.location_name} (${updated.city})`,
      entityType: "customer",
      entityId: input.customerId,
      customerId: input.customerId,
    }),
    writeAuditLog(ctx, {
      action: "customer_location.updated",
      entityType: "customer_location",
      entityId: updated.id,
      previousValues: {
        location_name: existing.location_name,
        lat: existing.lat ?? null,
        lng: existing.lng ?? null,
        geofence_radius_m: existing.geofence_radius_m ?? 150,
        geo_source: existing.geo_source ?? null,
      },
      newValues: {
        location_name: updated.location_name,
        lat: updated.lat ?? null,
        lng: updated.lng ?? null,
        geofence_radius_m: updated.geofence_radius_m ?? 150,
        geo_source: updated.geo_source ?? null,
      },
      metadata: {
        customer_id: input.customerId,
      },
    }),
  ]);

  return updated;
}
