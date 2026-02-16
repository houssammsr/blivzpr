"use client"

import * as React from "react"
import { LogoIcon } from "@/components/landing/logo"

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

export function TeamSwitcher({
  teams,
}: {
  teams: {
    name: string
    plan: string
  }[]
}) {
  const team = teams[0]

  if (!team) {
    return null
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
          className="pointer-events-none"
            >
            <div className="flex aspect-square size-8 items-center justify-center">
              <LogoIcon className="size-6" uniColor={true} />
            </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-medium font-[family-name:var(--font-dm-sans)]">{team.name}</span>
            <span className="truncate text-xs">{team.plan}</span>
              </div>
            </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
