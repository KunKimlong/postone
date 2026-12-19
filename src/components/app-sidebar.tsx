"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  CreditCard,
  LayoutGrid,
  Megaphone,
  PenLine,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";
import { Logo } from "@/components/logo";

type NavItem = { label: string; href: string; icon: LucideIcon; ready: boolean };

// Only screens that exist are links. The others show as "Soon" until their task is built.
const NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutGrid, ready: true },
  { label: "New post", href: "/compose", icon: PenLine, ready: true },
  { label: "Calendar", href: "/calendar", icon: CalendarDays, ready: false },
  { label: "Analytics", href: "/analytics", icon: BarChart3, ready: false },
  { label: "Ads", href: "/ads", icon: Megaphone, ready: false },
  { label: "Accounts", href: "/accounts", icon: Users, ready: true },
  { label: "Billing", href: "/billing", icon: CreditCard, ready: false },
  { label: "Settings", href: "/settings", icon: Settings, ready: false },
];

export function AppSidebar({ accountsUsed, accountsLimit }: { accountsUsed: number; accountsLimit: number }) {
  const pathname = usePathname();
  const percent = Math.round((accountsUsed / accountsLimit) * 100);

  return (
    <aside className="flex w-full flex-col gap-6 bg-sidebar px-4 py-6 text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0">
      <Logo className="px-2 text-white" />

      <nav aria-label="Main" className="flex flex-row flex-wrap gap-1 md:flex-col">
        {NAV.map(({ label, href, icon: Icon, ready }) => {
          const active = pathname === href;
          const base = "flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-[15px] font-medium";
          if (!ready) {
            return (
              <span key={href} aria-disabled="true" className={cn(base, "cursor-default text-sidebar-foreground/60")}>
                <Icon className="size-5" aria-hidden="true" />
                {label}
                <span className="ml-auto hidden rounded-full bg-sidebar-accent px-2 py-0.5 text-[11px] font-semibold md:inline">
                  Soon
                </span>
              </span>
            );
          }
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                base,
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring",
                active
                  ? "bg-sidebar-primary font-semibold text-sidebar-primary-foreground"
                  : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto hidden rounded-2xl bg-sidebar-accent p-4 text-sm md:block">
        <p className="mb-1 text-[15px] font-bold text-white">Business plan</p>
        <p>
          {accountsUsed} of {accountsLimit} accounts
        </p>
        <div
          className="mt-3 h-1.5 rounded-full bg-white/15"
          role="progressbar"
          aria-label="Accounts used"
          aria-valuenow={accountsUsed}
          aria-valuemin={0}
          aria-valuemax={accountsLimit}
        >
          <div className="h-1.5 rounded-full bg-chart-2" style={{ width: `${percent}%` }} />
        </div>
      </div>
    </aside>
  );
}
