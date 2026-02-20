'use client';

import * as React from 'react';
import { FileSpreadsheet, Link2, Key, CreditCard } from 'lucide-react';

import { NavUser } from '@/components/nav-user';
import { TeamSwitcher } from '@/components/team-switcher';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from '@/components/ui/sidebar';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/auth-client';

const navItems = [
  {
    title: 'Lists',
    path: '/lists',
    icon: FileSpreadsheet,
  },
  {
    title: 'Connections',
    path: '/settings/connections',
    icon: Link2,
  },
  {
    title: 'API Keys',
    path: '/settings/api-keys',
    icon: Key,
  },
  {
    title: 'Billing',
    path: '/billing',
    icon: CreditCard,
  },
];

const getTeamData = (userPlan: string) => [
  {
    name: 'blivz',
    plan: userPlan,
  },
];

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  userPlan: string;
}

export function AppSidebar({ userPlan, ...props }: AppSidebarProps) {
  const pathname = usePathname();
  const { data } = useSession();

  const userData = {
    user: {
      name: data?.user?.name || 'User',
      email: data?.user?.email || 'user@example.com',
      avatar: data?.user?.image || null,
    },
    teams: getTeamData(userPlan),
  };

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <TeamSwitcher teams={userData.teams} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>BlivzList</SidebarGroupLabel>
          <SidebarMenu>
            {navItems.map(item => {
              const isActive = pathname === item.path || pathname.startsWith(item.path);

              return (
                <SidebarMenuItem key={item.path}>
                  <Link href={item.path} passHref>
                    <SidebarMenuButton isActive={isActive} tooltip={item.title}>
                      <item.icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </Link>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={userData.user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
