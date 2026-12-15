import { AppShell } from "@/components/layout/app-shell";
import { requireActiveProfile } from "@/lib/auth/session";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const profile = await requireActiveProfile();

  return <AppShell profile={profile}>{children}</AppShell>;
}
