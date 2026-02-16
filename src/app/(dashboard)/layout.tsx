import { AppSidebar } from '@/components/app-sidebar';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import { ModeToggle } from '@/components/theme-toggle';
import { getUserPlan } from '../data/user/user-subscription';
import { BearerTokenInitializer } from '@/components/auth/bearer-token-initializer';

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Fetch the user's subscription plan at the layout level
  const userPlan = await getUserPlan();

  return (
    <SidebarProvider>
      <BearerTokenInitializer />
      <AppSidebar userPlan={userPlan} />
      <SidebarInset>
        <header className="flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
          <div className="flex items-center gap-2 px-4">
            <SidebarTrigger className="-ml-1" />
          </div>
          <div className="mr-4 ml-auto">
            <ModeToggle />
          </div>
        </header>
        <div className="px-4 md:px-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
