"use client";

import { useTranslations } from "next-intl";
import { Ban, Check, Clock, Eye, Link2Off, LoaderCircle, Minus, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "cn";
import type { AccountView, TargetStatus } from "@/lib/api-types";

/** A status is an icon and a word, never only a colour. Only what needs the creator gets a coloured background. */
function Status({ icon: Icon, className, children }: { icon: LucideIcon; className: string; children: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold", className)}>
      <Icon className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
      {children}
    </span>
  );
}

const LOUD = "rounded-md px-2 py-1";
const PUBLISHING = {
  icon: LoaderCircle,
  className: "text-progress [&_svg]:animate-spin motion-reduce:[&_svg]:animate-none",
};
const POST: Record<TargetStatus, { icon: LucideIcon; className: string }> = {
  SCHEDULED: { icon: Clock, className: "text-progress" },
  QUEUED: PUBLISHING,
  PUBLISHING,
  LIVE: { icon: Check, className: "text-live" },
  NEEDS_ACTION: { icon: Eye, className: cn(LOUD, "bg-action-bg text-action") },
  FAILED: { icon: TriangleAlert, className: cn(LOUD, "bg-failed-bg text-failed") },
  CANCELED: { icon: Ban, className: "text-muted-foreground" },
};

export function PostStatus({ status }: { status: TargetStatus }) {
  const t = useTranslations("postStatus");
  return <Status {...POST[status]}>{t(status)}</Status>;
}

const ACCOUNT: Record<AccountView["status"] | "notUsed", { icon: LucideIcon; className: string }> = {
  CONNECTED: { icon: Check, className: "text-live" },
  NEEDS_RECONNECT: { icon: Link2Off, className: cn(LOUD, "bg-action-bg text-action") },
  DISCONNECTED: { icon: Minus, className: "text-muted-foreground" },
  notUsed: { icon: Minus, className: "text-muted-foreground" },
};

export function AccountStatus({ account }: { account: AccountView }) {
  const t = useTranslations("accountStatus");
  const key = account.status === "CONNECTED" && !account.inUse ? "notUsed" : account.status;
  return <Status {...ACCOUNT[key]}>{t(key)}</Status>;
}
