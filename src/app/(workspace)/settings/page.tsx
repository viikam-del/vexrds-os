import { requirePageAuthContext } from "@/core/auth/context";
import { PageHeader } from "@/components/shared/page-header";
import { AccountSettingsClient } from "@/components/modules/settings/account-settings-client";

export default async function AccountSettingsPage() {
  const auth = await requirePageAuthContext();

  return (
    <div>
      <PageHeader
        title="My Account & Security"
        description="Update your contact details, change password, and review your active workspace roles and capabilities."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Account Settings" },
        ]}
      />
      <AccountSettingsClient auth={auth} />
    </div>
  );
}
