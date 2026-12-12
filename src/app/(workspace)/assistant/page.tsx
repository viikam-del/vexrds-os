import { can, requirePageAuthContext } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import { AssistantClient } from "@/components/modules/intelligence/assistant-client";

export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; machineId?: string; q?: string }>;
}) {
  const auth = await requirePageAuthContext();
  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();

  const canViewCustomers = can(auth, "customers", "view");
  const canViewCrm = can(auth, "crm", "view");
  const canViewCatalog =
    can(auth, "catalog", "view") || can(auth, "service", "view");

  const [customersRes, leadsRes, machinesRes, logsRes] = await Promise.all([
    canViewCustomers
      ? supabase
          .from("customers")
          .select("id, business_name, customer_code")
          .eq("company_id", auth.company.id)
          .is("deleted_at", null)
          .order("business_name", { ascending: true })
          .limit(60)
      : Promise.resolve({ data: [] }),
    canViewCrm
      ? supabase
          .from("leads")
          .select("id, lead_name, lead_code, business_name")
          .eq("company_id", auth.company.id)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] }),
    canViewCatalog || canViewCustomers
      ? supabase
          .from("machine_instances")
          .select("id, machine_code, model_name, serial_number")
          .eq("company_id", auth.company.id)
          .is("deleted_at", null)
          .order("machine_code", { ascending: true })
          .limit(80)
      : Promise.resolve({ data: [] }),
    supabase
      .from("ai_interaction_logs")
      .select("id, mode, provider, prompt_summary, created_at")
      .eq("company_id", auth.company.id)
      .eq("employee_id", auth.employee.id)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  return (
    <AssistantClient
      currentEmployeeId={auth.employee.id}
      geminiConfigured={Boolean(process.env.GEMINI_API_KEY)}
      canCreateCrm={can(auth, "crm", "create")}
      customers={
        (customersRes.data ?? []) as Array<{
          id: string;
          business_name: string;
          customer_code: string;
        }>
      }
      leads={
        (leadsRes.data ?? []) as Array<{
          id: string;
          lead_name: string;
          lead_code: string;
          business_name: string | null;
        }>
      }
      machines={
        (machinesRes.data ?? []) as Array<{
          id: string;
          machine_code: string;
          model_name: string;
          serial_number: string | null;
        }>
      }
      recentLogs={
        (logsRes.data ?? []) as Array<{
          id: string;
          mode: string;
          provider: string;
          prompt_summary: string;
          created_at: string;
        }>
      }
      initialTab={sp.tab ?? "assistant"}
      initialMachineId={sp.machineId ?? ""}
      initialQuestion={sp.q ?? ""}
    />
  );
}
