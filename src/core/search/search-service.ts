import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { createServerSupabaseClient } from "@/core/db/server";

export interface SearchResultItem {
  id: string;
  group:
    | "Customers"
    | "Contacts"
    | "Leads"
    | "Opportunities"
    | "Service Tickets"
    | "Machines"
    | "Products"
    | "Knowledge Base"
    | "Calendar Events"
    | "Tasks"
    | "Employees";
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
}

export async function universalSearch(
  ctx: AuthContext,
  rawQuery: string
): Promise<SearchResultItem[]> {
  const q = rawQuery.trim();
  if (q.length < 2) return [];

  const supabase = await createServerSupabaseClient();
  const pattern = `%${q}%`;
  const results: SearchResultItem[] = [];

  const canViewCustomers = hasPermission(ctx.permissions, "customers", "view");
  const canViewCrm = hasPermission(ctx.permissions, "crm", "view");
  const canViewService = hasPermission(ctx.permissions, "service", "view");
  const canViewCatalog =
    hasPermission(ctx.permissions, "catalog", "view") || canViewService;
  const canViewCalendar = hasPermission(ctx.permissions, "calendar", "view");
  const canViewTasks = hasPermission(ctx.permissions, "tasks", "view");

  const [
    customersRes,
    contactsRes,
    leadsRes,
    oppsRes,
    ticketsRes,
    machinesRes,
    productsRes,
    kbRes,
    eventsRes,
    tasksRes,
    employeesRes,
  ] = await Promise.all([
    canViewCustomers
      ? supabase
          .from("customers")
          .select("id, customer_code, business_name, primary_phone, status")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .or(
            `business_name.ilike.${pattern},customer_code.ilike.${pattern},primary_phone.ilike.${pattern},primary_email.ilike.${pattern}`
          )
          .limit(6)
      : Promise.resolve({ data: [], error: null }),
    canViewCustomers
      ? supabase
          .from("customer_contacts")
          .select("id, customer_id, full_name, designation, phones, emails")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .ilike("full_name", pattern)
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    canViewCrm
      ? supabase
          .from("leads")
          .select("id, lead_code, lead_name, business_name, phone, status_code")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .or(
            `lead_name.ilike.${pattern},lead_code.ilike.${pattern},business_name.ilike.${pattern},phone.ilike.${pattern}`
          )
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    canViewCrm
      ? supabase
          .from("sales_opportunities")
          .select("id, opportunity_code, title, stage_code")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .or(`title.ilike.${pattern},opportunity_code.ilike.${pattern}`)
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    canViewService
      ? supabase
          .from("service_tickets")
          .select(
            "id, ticket_number, problem_description, machine_serial_snapshot, status_code"
          )
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .or(
            `ticket_number.ilike.${pattern},problem_description.ilike.${pattern},machine_serial_snapshot.ilike.${pattern}`
          )
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    canViewCatalog || canViewCustomers
      ? supabase
          .from("machine_instances")
          .select("id, machine_code, brand, model_name, serial_number, operational_status")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .or(
            `machine_code.ilike.${pattern},model_name.ilike.${pattern},brand.ilike.${pattern},serial_number.ilike.${pattern}`
          )
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    canViewCatalog
      ? supabase
          .from("products")
          .select("id, sku, name, brand, model, product_type")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .or(
            `name.ilike.${pattern},sku.ilike.${pattern},brand.ilike.${pattern},model.ilike.${pattern}`
          )
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    canViewCatalog
      ? supabase
          .from("kb_articles")
          .select("id, article_code, title, article_type, error_code, brand")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .or(
            `title.ilike.${pattern},article_code.ilike.${pattern},error_code.ilike.${pattern},technical_topic.ilike.${pattern}`
          )
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    canViewCalendar
      ? supabase
          .from("calendar_events")
          .select("id, title, category_code, start_at, status")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .ilike("title", pattern)
          .order("start_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    canViewTasks
      ? supabase
          .from("tasks")
          .select("id, title, status, priority")
          .eq("company_id", ctx.company.id)
          .is("deleted_at", null)
          .ilike("title", pattern)
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("employees")
      .select("id, employee_code, full_name, designation, email, phone")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null)
      .or(
        `full_name.ilike.${pattern},employee_code.ilike.${pattern},designation.ilike.${pattern},email.ilike.${pattern}`
      )
      .limit(5),
  ]);

  for (const c of customersRes.data ?? []) {
    results.push({
      id: `customer-${c.id}`,
      group: "Customers",
      title: c.business_name,
      subtitle: `${c.customer_code}${c.primary_phone ? ` · ${c.primary_phone}` : ""}`,
      href: `/customers/${c.id}`,
      badge: c.status,
    });
  }

  for (const contact of contactsRes.data ?? []) {
    const phone = Array.isArray(contact.phones) ? contact.phones[0] : "";
    results.push({
      id: `contact-${contact.id}`,
      group: "Contacts",
      title: contact.full_name,
      subtitle:
        [contact.designation, phone].filter(Boolean).join(" · ") ||
        "Customer contact",
      href: `/customers/${contact.customer_id}?tab=contacts`,
    });
  }

  for (const l of leadsRes.data ?? []) {
    results.push({
      id: `lead-${l.id}`,
      group: "Leads",
      title: l.lead_name,
      subtitle: [l.lead_code, l.business_name, l.phone].filter(Boolean).join(" · "),
      href: `/crm/leads?lead=${l.id}`,
      badge: l.status_code,
    });
  }

  for (const o of oppsRes.data ?? []) {
    results.push({
      id: `opp-${o.id}`,
      group: "Opportunities",
      title: o.title,
      subtitle: o.opportunity_code,
      href: `/crm/pipeline?opp=${o.id}`,
      badge: o.stage_code.replace(/_/g, " "),
    });
  }

  for (const st of ticketsRes.data ?? []) {
    results.push({
      id: `ticket-${st.id}`,
      group: "Service Tickets",
      title: st.ticket_number,
      subtitle: [st.machine_serial_snapshot, st.problem_description]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 90),
      href: `/service/tickets?ticket=${st.id}`,
      badge: st.status_code.replace(/_/g, " "),
    });
  }

  for (const m of machinesRes.data ?? []) {
    results.push({
      id: `machine-${m.id}`,
      group: "Machines",
      title: `${m.machine_code} · ${m.model_name}`,
      subtitle: [m.brand, m.serial_number ? `SN ${m.serial_number}` : ""]
        .filter(Boolean)
        .join(" · "),
      href: `/machines/${m.id}`,
      badge: m.operational_status.replace(/_/g, " "),
    });
  }

  for (const p of productsRes.data ?? []) {
    results.push({
      id: `product-${p.id}`,
      group: "Products",
      title: p.name,
      subtitle: [p.sku, p.brand, p.model].filter(Boolean).join(" · "),
      href: `/catalog/${p.id}`,
      badge: p.product_type.replace(/_/g, " "),
    });
  }

  for (const kb of kbRes.data ?? []) {
    results.push({
      id: `kb-${kb.id}`,
      group: "Knowledge Base",
      title: kb.title,
      subtitle: [
        kb.article_code,
        kb.error_code ? `Error ${kb.error_code}` : "",
        kb.brand,
      ]
        .filter(Boolean)
        .join(" · "),
      href: `/knowledge/${kb.id}`,
      badge: kb.article_type.replace(/_/g, " "),
    });
  }

  for (const ev of eventsRes.data ?? []) {
    results.push({
      id: `event-${ev.id}`,
      group: "Calendar Events",
      title: ev.title,
      subtitle: `${ev.category_code.replace(/_/g, " ")} · ${new Date(
        ev.start_at
      ).toLocaleDateString()}`,
      href: `/calendar?event=${ev.id}`,
      badge: ev.status,
    });
  }

  for (const t of tasksRes.data ?? []) {
    results.push({
      id: `task-${t.id}`,
      group: "Tasks",
      title: t.title,
      subtitle: `Priority: ${t.priority}`,
      href: `/tasks?task=${t.id}`,
      badge: t.status,
    });
  }

  for (const emp of employeesRes.data ?? []) {
    results.push({
      id: `emp-${emp.id}`,
      group: "Employees",
      title: emp.full_name,
      subtitle: `${emp.employee_code} · ${emp.designation}`,
      href: hasPermission(ctx.permissions, "admin", "view")
        ? `/admin/employees?q=${encodeURIComponent(emp.full_name)}`
        : "/",
    });
  }

  return results;
}
