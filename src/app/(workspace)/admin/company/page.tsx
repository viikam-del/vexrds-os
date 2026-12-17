import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listSystemConfigs } from "@/modules/admin/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { CompanyConfigClient } from "@/components/modules/admin/company-config-client";

export default async function AdminCompanyPage() {
  const auth = await requirePageAuthContext();
  if (!can(auth, "admin", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view company configuration."
      />
    );
  }

  const configs = await listSystemConfigs(auth.company.id);

  return (
    <div>
      <PageHeader
        title="Company & System Configuration"
        description="Configure organization details, working hours, and customizable dropdown lists across modules."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Administration" },
          { label: "Company & Config" },
        ]}
      />
      <CompanyConfigClient
        company={auth.company}
        configs={configs}
        canEdit={can(auth, "admin", "edit")}
        envStatus={{
          adminKeyConfigured: Boolean(
            process.env.SUPABASE_SECRET_KEY ??
              process.env.SUPABASE_SERVICE_ROLE_KEY
          ),
          geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
          cronSecretConfigured: Boolean(process.env.CRON_SECRET),
        }}
      />
    </div>
  );
}
