import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { logActivity } from "@/core/activity/activity-service";
import { createServerSupabaseClient } from "@/core/db/server";

export async function seedCompanyDemoData(
  ctx: AuthContext
): Promise<{ summary: string; seededCounts: Record<string, number> }> {
  requirePermission(ctx, "admin", "edit");
  const supabase = await createServerSupabaseClient();
  const companyId = ctx.company.id;
  const counts: Record<string, number> = {
    employees: 0,
    products: 0,
    customers: 0,
    machines: 0,
    amcContracts: 0,
    leads: 0,
    opportunities: 0,
    tickets: 0,
    kbArticles: 0,
    events: 0,
  };

  // 1. Roles & Capabilities lookup
  const [{ data: rolesData }, { data: capsData }] = await Promise.all([
    supabase.from("roles").select("id, code").eq("company_id", companyId),
    supabase.from("capabilities").select("id, code").eq("company_id", companyId),
  ]);
  const roleByCode = new Map((rolesData ?? []).map((r) => [r.code, r.id]));
  const capByCode = new Map((capsData ?? []).map((c) => [c.code, c.id]));

  // 2. Seed representative 9 colleagues (EMP-0002..EMP-0010)
  const sampleStaff = [
    { code: "EMP-0002", name: "Arjun Nair", email: "arjun.nair@vexrds.demo", desig: "Head Engineer", role: "head_engineer", field: true, caps: ["dispatch_lead", "dtf_specialist", "uv_specialist", "installation_commissioning"] },
    { code: "EMP-0003", name: "Karthik Raja", email: "karthik.r@vexrds.demo", desig: "Senior Field Engineer", role: "field_engineer", field: true, caps: ["dtf_specialist", "installation_commissioning"] },
    { code: "EMP-0004", name: "Deepak Sharma", email: "deepak.s@vexrds.demo", desig: "UV Field Engineer", role: "field_engineer", field: true, caps: ["uv_specialist", "installation_commissioning"] },
    { code: "EMP-0005", name: "Suresh Babu", email: "suresh.b@vexrds.demo", desig: "Service Engineer", role: "field_engineer", field: true, caps: ["sublimation_specialist", "dtf_specialist"] },
    { code: "EMP-0006", name: "Priya Menon", email: "priya.m@vexrds.demo", desig: "Sales Lead", role: "sales_rep", field: false, caps: ["sales_acquisition", "technical_demo"] },
    { code: "EMP-0007", name: "Raghav Kulkarni", email: "raghav.k@vexrds.demo", desig: "Sales Executive", role: "sales_rep", field: false, caps: ["sales_acquisition"] },
    { code: "EMP-0008", name: "Meera Iyer", email: "meera.i@vexrds.demo", desig: "Operations Coordinator", role: "operations_coordinator", field: false, caps: ["customer_coordination"] },
    { code: "EMP-0009", name: "Nitin Joshi", email: "nitin.j@vexrds.demo", desig: "Dispatch & Spares Coordinator", role: "operations_coordinator", field: false, caps: ["customer_coordination", "dispatch_lead"] },
    { code: "EMP-0010", name: "Ananya Das", email: "ananya.d@vexrds.demo", desig: "Customer Success & AMC Ops", role: "operations_coordinator", field: false, caps: ["customer_coordination"] },
  ];

  const empIdByCode = new Map<string, string>([["EMP-0001", ctx.employee.id]]);
  for (const s of sampleStaff) {
    const { data: existing } = await supabase
      .from("employees")
      .select("id")
      .eq("company_id", companyId)
      .eq("employee_code", s.code)
      .maybeSingle();

    if (existing) {
      empIdByCode.set(s.code, existing.id);
      for (const cCode of s.caps) {
        const capId = capByCode.get(cCode);
        if (capId) {
          await supabase.from("employee_capabilities").upsert(
            {
              employee_id: existing.id,
              capability_id: capId,
              proficiency_level: 4,
            },
            { onConflict: "employee_id,capability_id", ignoreDuplicates: true }
          );
        }
      }
      continue;
    }

    const { data: inserted } = await supabase
      .from("employees")
      .insert({
        company_id: companyId,
        employee_code: s.code,
        full_name: s.name,
        email: s.email,
        designation: s.desig,
        status: "active",
        is_field_eligible: s.field,
        reporting_manager_id: ctx.employee.id,
      })
      .select("id")
      .single();

    if (inserted) {
      empIdByCode.set(s.code, inserted.id);
      counts.employees += 1;
      const roleId = roleByCode.get(s.role);
      if (roleId) {
        await supabase.from("employee_roles").insert({ employee_id: inserted.id, role_id: roleId });
      }
      for (const cCode of s.caps) {
        const capId = capByCode.get(cCode);
        if (capId) {
          await supabase.from("employee_capabilities").insert({
            employee_id: inserted.id,
            capability_id: capId,
            proficiency_level: 4,
          });
        }
      }
    }
  }

  const headEngId = empIdByCode.get("EMP-0002") ?? ctx.employee.id;
  const dtfEngId = empIdByCode.get("EMP-0003") ?? ctx.employee.id;
  const uvEngId = empIdByCode.get("EMP-0004") ?? ctx.employee.id;
  const salesId = empIdByCode.get("EMP-0006") ?? ctx.employee.id;

  // 3. Seed Products & Compatibility
  const sampleProducts = [
    { sku: "VEX-DTF-600", name: "VEXRDS Pro 60cm DTF Printer", brand: "VEXRDS", model: "TX-600 i3200", category_code: "dtf_printers", product_type: "machine", stock_qty: 3, reorder_level: 1, unit_of_measure: "units", unit_price: 540000, description: "Industrial dual-head Epson i3200-A1 DTF printer with integrated powder shaker & curing oven.", specifications: { "Print Width": "600 mm", Printheads: "Dual i3200-A1", "Ink Channels": "CMYK + White" } },
    { sku: "VEX-UV-2513", name: "VEXRDS Flatbed UV 2513", brand: "VEXRDS", model: "UV-2513G", category_code: "uv_printers", product_type: "machine", stock_qty: 2, reorder_level: 1, unit_of_measure: "units", unit_price: 1250000, description: "High-speed flatbed UV LED printer for signage, acrylic, metal, and rigid packaging.", specifications: { "Bed Size": "2500 x 1300 mm", Curing: "Dual Water-Cooled UV LED" } },
    { sku: "VEX-SUB-190", name: "VEXRDS Dye-Sub 1900 Roll Printer", brand: "VEXRDS", model: "DS-1904", category_code: "sublimation_printers", product_type: "machine", stock_qty: 4, reorder_level: 1, unit_of_measure: "units", unit_price: 680000, description: "4-head high-speed sublimation textile printer for sportswear and polyester rolls.", specifications: { "Print Width": "1900 mm", Speed: "145 sqm/hr" } },
    { sku: "INK-DTF-WHT-1L", name: "High-Opacity White DTF Ink (1L)", brand: "VEXRDS", model: "DTF-WHT-1000", category_code: "consumables", product_type: "consumable", stock_qty: 28, reorder_level: 10, unit_of_measure: "liters", unit_price: 2800, description: "Low-sediment titanium white DTF pigment ink.", specifications: { Viscosity: "4.5-5.5 cPs", "Shelf Life": "12 Months" } },
    { sku: "PRT-I3200-HD", name: "Epson i3200-A1 Printhead Assembly", brand: "Epson", model: "I3200-A1", category_code: "spare_parts", product_type: "spare_part", stock_qty: 2, reorder_level: 3, unit_of_measure: "pcs", unit_price: 42000, description: "OEM PrecisionCore printhead for DTF & Sublimation.", specifications: { Nozzles: "3200 (8 x 400)", Droplet: "3.8 pl" } },
    { sku: "PRT-DMP-I3200", name: "i3200 Ink Damper Set (Pack of 4)", brand: "VEXRDS", model: "DMP-4P", category_code: "spare_parts", product_type: "spare_part", stock_qty: 16, reorder_level: 6, unit_of_measure: "packs", unit_price: 1850, description: "Solvent-resistant square ink dampers with stainless filter mesh.", specifications: { Compatibility: "i3200 / DX7" } },
  ];

  const prodIdBySku = new Map<string, string>();
  for (const p of sampleProducts) {
    const { data: existing } = await supabase
      .from("products")
      .select("id")
      .eq("company_id", companyId)
      .eq("sku", p.sku)
      .maybeSingle();
    if (existing) {
      prodIdBySku.set(p.sku, existing.id);
      continue;
    }
    const { data: inserted } = await supabase
      .from("products")
      .insert({ ...p, company_id: companyId, created_by: ctx.employee.id, updated_by: ctx.employee.id })
      .select("id")
      .single();
    if (inserted) {
      prodIdBySku.set(p.sku, inserted.id);
      counts.products += 1;
    }
  }

  const dtfProdId = prodIdBySku.get("VEX-DTF-600");
  if (dtfProdId) {
    for (const [sku, cType] of [
      ["INK-DTF-WHT-1L", "consumable"],
      ["PRT-I3200-HD", "spare_part"],
      ["PRT-DMP-I3200", "spare_part"],
    ] as const) {
      const targetId = prodIdBySku.get(sku);
      if (targetId) {
        await supabase.from("product_compatibility").upsert(
          { company_id: companyId, machine_product_id: dtfProdId, compatible_product_id: targetId, compatibility_type: cType, created_by: ctx.employee.id },
          { onConflict: "machine_product_id,compatible_product_id", ignoreDuplicates: true }
        );
      }
    }
  }

  // 4. Customers, Contacts, Locations
  const sampleCustomers = [
    { code: "CUST-0001", name: "ColorMax Textile Prints Pvt Ltd", cat: "apparel_garment", phone: "+91 98201 44510", email: "ops@colormax.demo", city: "Tirupur", state: "Tamil Nadu", addr: "Plot 42, Apparel Park Road", contact: "Rohan Mehta", role: "Production Head" },
    { code: "CUST-0002", name: "BrightSign Displays LLP", cat: "signage_display", phone: "+91 98450 22190", email: "print@brightsign.demo", city: "Bengaluru", state: "Karnataka", addr: "No 18, Peenya Industrial Area", contact: "Kavita Rao", role: "Plant Director" },
    { code: "CUST-0003", name: "Apex Packaging & Labels", cat: "packaging_labels", phone: "+91 98111 77430", email: "qa@apexlabels.demo", city: "Noida", state: "Uttar Pradesh", addr: "Sector 63, Block C-112", contact: "Manish Verma", role: "Operations Manager" },
  ];

  const custByCode = new Map<string, { id: string; locId: string | null; contactId: string | null }>();
  for (const c of sampleCustomers) {
    const { data: existing } = await supabase
      .from("customers")
      .select("id")
      .eq("company_id", companyId)
      .eq("customer_code", c.code)
      .maybeSingle();
    if (existing) {
      const { data: locs } = await supabase.from("customer_locations").select("id").eq("customer_id", existing.id).limit(1);
      const { data: cons } = await supabase.from("customer_contacts").select("id").eq("customer_id", existing.id).limit(1);
      custByCode.set(c.code, { id: existing.id, locId: locs?.[0]?.id ?? null, contactId: cons?.[0]?.id ?? null });
      continue;
    }

    const { data: cust, error: custErr } = await supabase
      .from("customers")
      .insert({
        company_id: companyId,
        customer_code: c.code,
        business_name: c.name,
        category: c.cat,
        primary_phone: c.phone,
        primary_email: c.email,
        relationship_manager_id: salesId,
        status: "active",
        created_by: ctx.employee.id,
        updated_by: ctx.employee.id,
      })
      .select("id")
      .single();

    if (custErr || !cust) {
      throw new Error(`Demo seed failed inserting customer ${c.code}: ${custErr?.message ?? "Unknown"}`);
    }

    counts.customers += 1;
    const [{ data: contact }, { data: location }] = await Promise.all([
      supabase.from("customer_contacts").insert({
        company_id: companyId, customer_id: cust.id, full_name: c.contact, designation: c.role, phones: [c.phone], emails: [c.email], is_primary: true, created_by: ctx.employee.id,
      }).select("id").single(),
      supabase.from("customer_locations").insert({
        company_id: companyId, customer_id: cust.id, location_name: "Main Print Plant", address_line1: c.addr, city: c.city, state: c.state, is_primary: true, created_by: ctx.employee.id,
      }).select("id").single(),
    ]);
    custByCode.set(c.code, { id: cust.id, locId: location?.id ?? null, contactId: contact?.id ?? null });
  }

  const c1 = custByCode.get("CUST-0001");
  const c2 = custByCode.get("CUST-0002");
  const now = new Date();
  const plus20Days = new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const plus180Days = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  // 5. Seed Machines + AMC Contracts
  const machineIdByCode = new Map<string, string>();
  if (c1 && c2) {
    const sampleMachines = [
      { code: "MCH-2026-0001", customer_id: c1.id, loc_id: c1.locId, product_id: dtfProdId ?? null, brand: "VEXRDS", model_name: "TX-600 i3200", serial_number: "VEX-DTF-26-1001", install_date: "2026-01-15", w_start: "2026-01-15", w_end: plus20Days, eng: dtfEngId, status: "under_repair" },
      { code: "MCH-2026-0002", customer_id: c2.id, loc_id: c2.locId, product_id: prodIdBySku.get("VEX-UV-2513") ?? null, brand: "VEXRDS", model_name: "UV-2513G", serial_number: "VEX-UV-26-2044", install_date: "2026-07-10", w_start: "2026-07-10", w_end: plus180Days, eng: uvEngId, status: "active" },
    ];
    for (const m of sampleMachines) {
      const { data: existing } = await supabase.from("machine_instances").select("id").eq("company_id", companyId).eq("machine_code", m.code).maybeSingle();
      if (existing) {
        machineIdByCode.set(m.code, existing.id);
        continue;
      }
      const { data: ins, error: mErr } = await supabase.from("machine_instances").insert({
        company_id: companyId, machine_code: m.code, customer_id: m.customer_id, customer_location_id: m.loc_id, product_id: m.product_id, brand: m.brand, model_name: m.model_name, serial_number: m.serial_number, purchase_date: m.install_date, installation_date: m.install_date, warranty_start_date: m.w_start, warranty_end_date: m.w_end, installation_engineer_id: m.eng, operational_status: m.status, created_by: ctx.employee.id, updated_by: ctx.employee.id,
      }).select("id").single();
      if (mErr || !ins) {
        throw new Error(`Demo seed failed inserting machine ${m.code}: ${mErr?.message ?? "Unknown"}`);
      }
      machineIdByCode.set(m.code, ins.id);
      counts.machines += 1;
    }

    const m1 = machineIdByCode.get("MCH-2026-0001");
    if (m1) {
      const { data: existingAmc } = await supabase.from("amc_contracts").select("id").eq("company_id", companyId).eq("contract_number", "AMC-2026-0001").maybeSingle();
      if (!existingAmc) {
        const { error: amcErr } = await supabase.from("amc_contracts").insert({
          company_id: companyId, contract_number: "AMC-2026-0001", customer_id: c1.id, machine_id: m1, contract_type: "comprehensive", start_date: "2026-01-15", end_date: plus20Days, pm_frequency_days: 90, visits_included: 4, visits_used: 2, sla_response_hours: 12, annual_value: 65000, status: "expiring_soon", next_pm_due_date: now.toISOString().slice(0, 10), notes: "Priority apparel unit — includes quarterly damper & encoder inspection.", created_by: ctx.employee.id, updated_by: ctx.employee.id,
        });
        if (amcErr) {
          throw new Error(`Demo seed failed inserting AMC: ${amcErr.message}`);
        }
        counts.amcContracts += 1;
      }
    }
  }

  // 6. Seed Leads, Opportunities, Tickets, KB Articles, Calendar Event
  const { count: leadCount } = await supabase.from("leads").select("id", { count: "exact", head: true }).eq("company_id", companyId);
  if ((leadCount ?? 0) === 0 && c1 && c2) {
    const { error: leadErr } = await supabase.from("leads").insert([
      { company_id: companyId, lead_code: "LD-2026-0001", lead_name: "Tirupur Export Hub — DTF Line", business_name: "KnitWave Exports", contact_person: "Sandeep Kumar", phone: "+91 98940 11223", city: "Tirupur", product_interest: "VEXRDS Pro 60cm DTF Printer", estimated_value: 540000, source_code: "referral", priority: "high", assigned_to: salesId, status_code: "qualified", created_by: ctx.employee.id, updated_by: ctx.employee.id },
      { company_id: companyId, lead_code: "LD-2026-0002", lead_name: "Metro Signage UV Upgrade", business_name: "Metro Signage Co", contact_person: "Anita Desai", phone: "+91 98220 99811", city: "Pune", product_interest: "VEXRDS Flatbed UV 2513", estimated_value: 1250000, source_code: "website", priority: "urgent", assigned_to: salesId, status_code: "new", created_by: ctx.employee.id, updated_by: ctx.employee.id },
    ]);
    if (leadErr) throw new Error(`Demo seed failed inserting leads: ${leadErr.message}`);
    counts.leads += 2;

    const { error: oppErr } = await supabase.from("sales_opportunities").insert([
      { company_id: companyId, opportunity_code: "OPP-2026-0001", title: "ColorMax Second DTF Line", customer_id: c1.id, stage_code: "product_demo", estimated_value: 560000, probability: 65, priority: "high", owner_id: salesId, next_action: "Run 60cm white-ink wash-fastness sample demo with Arjun", next_action_due_at: new Date(now.getTime() + 2 * 86400000).toISOString(), created_by: ctx.employee.id, updated_by: ctx.employee.id },
      { company_id: companyId, opportunity_code: "OPP-2026-0002", title: "BrightSign UV Consumables Annual Supply", customer_id: c2.id, stage_code: "negotiation", estimated_value: 240000, probability: 80, priority: "medium", owner_id: salesId, next_action: "Finalize quarterly UV ink rebate schedule", next_action_due_at: new Date(now.getTime() + 3 * 86400000).toISOString(), created_by: ctx.employee.id, updated_by: ctx.employee.id },
    ]);
    if (oppErr) throw new Error(`Demo seed failed inserting opportunities: ${oppErr.message}`);
    counts.opportunities += 2;
  }

  const m1Id = machineIdByCode.get("MCH-2026-0001") ?? null;
  const { count: tktCount } = await supabase.from("service_tickets").select("id", { count: "exact", head: true }).eq("company_id", companyId);
  if ((tktCount ?? 0) === 0 && c1 && c2) {
    const { data: t1, error: t1Err } = await supabase.from("service_tickets").insert({
      company_id: companyId, ticket_number: "TKT-2026-0001", customer_id: c1.id, contact_id: c1.contactId, location_id: c1.locId, machine_id: m1Id, machine_serial_snapshot: "VEX-DTF-26-1001", service_category_code: "breakdown", priority: "urgent", status_code: "scheduled", problem_description: "ERR-014 white ink channel dropout on pass 2 after shift startup.", primary_engineer_id: dtfEngId, assigned_at: now.toISOString(), scheduled_at: new Date(now.getTime() + 2 * 3600000).toISOString(), created_by: ctx.employee.id, updated_by: ctx.employee.id,
    }).select("id").single();
    if (t1Err) throw new Error(`Demo seed failed inserting ticket 1: ${t1Err.message}`);

    const { error: t2Err } = await supabase.from("service_tickets").insert({
      company_id: companyId, ticket_number: "TKT-2026-0002", customer_id: c2.id, contact_id: c2.contactId, location_id: c2.locId, machine_id: machineIdByCode.get("MCH-2026-0002") ?? null, machine_serial_snapshot: "VEX-UV-26-2044", service_category_code: "maintenance", priority: "high", status_code: "pending_assignment", problem_description: "Quarterly UV LED intensity calibration and vacuum bed check.", created_by: ctx.employee.id, updated_by: ctx.employee.id,
    });
    if (t2Err) throw new Error(`Demo seed failed inserting ticket 2: ${t2Err.message}`);
    counts.tickets += 2;

    if (t1) {
      const startIso = new Date(now.getTime() + 2 * 3600000).toISOString();
      const endIso = new Date(now.getTime() + 4 * 3600000).toISOString();
      const { error: vErr } = await supabase.from("service_visits").insert({
        company_id: companyId, ticket_id: t1.id, visit_number: 1, lead_engineer_id: dtfEngId, visit_status: "scheduled", assigned_at: now.toISOString(), scheduled_start_at: startIso, scheduled_end_at: endIso, created_by: headEngId, updated_by: headEngId,
      });
      if (vErr) throw new Error(`Demo seed failed inserting visit: ${vErr.message}`);

      const { error: evErr } = await supabase.from("calendar_events").insert({
        company_id: companyId, title: "TKT-2026-0001 · ColorMax DTF White Ink Call", category_code: "service_call", module_source: "service", customer_id: c1.id, service_ticket_id: t1.id, location_text: "Main Print Plant, Tirupur", start_at: startIso, end_at: endIso, primary_employee_id: dtfEngId, status: "scheduled", created_by: headEngId, updated_by: headEngId,
      });
      if (evErr) throw new Error(`Demo seed failed inserting calendar event: ${evErr.message}`);
      counts.events += 1;
    }
  }

  const { count: kbCount } = await supabase.from("kb_articles").select("id", { count: "exact", head: true }).eq("company_id", companyId);
  if ((kbCount ?? 0) === 0) {
    await supabase.from("kb_articles").insert([
      { company_id: companyId, article_code: "KB-0001", title: "ERR-014 White Ink Dropout & Damper Priming SOP", article_type: "error_code_ref", product_category_code: "dtf_printers", brand: "VEXRDS", product_id: dtfProdId ?? null, problem_category: "Ink Flow", error_code: "ERR-014", technical_topic: "White Ink Circulation", summary: "Step-by-step flush and damper vacuum prime procedure for Epson i3200 DTF white channels.", content_markdown: "1. Agitate white ink tank and verify recirculation pump pressure (18-22 kPa).\n2. Inspect i3200 dampers for micro air bubbles or clogged mesh; replace with PRT-DMP-I3200 if back-pressure exceeds threshold.\n3. Clean capping station wiper blade with DTF cleaning solution and run 2 normal nozzle checks.", tags: ["dtf", "err-014", "i3200", "damper"], created_by: ctx.employee.id, updated_by: ctx.employee.id },
      { company_id: companyId, article_code: "KB-0002", title: "VEXRDS UV-2513G Quarterly Preventive Maintenance Checklist", article_type: "sop", product_category_code: "uv_printers", brand: "VEXRDS", product_id: prodIdBySku.get("VEX-UV-2513") ?? null, problem_category: "Preventive Maintenance", technical_topic: "UV Curing & Alignment", summary: "90-day checklist covering UV LED coolant, encoder strip cleaning, and carriage height calibration.", content_markdown: "1. Check UV LED chiller coolant level and purge radiator dust.\n2. Wipe linear encoder strip using lint-free swab + IPA.\n3. Verify carriage Z-height sensor repeatability within 0.1 mm.", tags: ["uv", "pm", "calibration"], created_by: ctx.employee.id, updated_by: ctx.employee.id },
    ]);
    counts.kbArticles += 2;
  }

  await logActivity(ctx, {
    action: "seeded_demo_data",
    entityType: "company",
    entityId: companyId,
    summary: `Seeded sample team (${counts.employees}), products (${counts.products}), customers (${counts.customers}), machines (${counts.machines}), and tickets (${counts.tickets})`,
  });

  return {
    summary: `Seeded ${counts.employees} team members, ${counts.products} products, ${counts.customers} customers, ${counts.machines} machines, ${counts.amcContracts} AMC contracts, ${counts.tickets} tickets, and ${counts.kbArticles} KB SOPs.`,
    seededCounts: counts,
  };
}
