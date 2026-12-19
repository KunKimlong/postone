import { cn } from "cn";
import type { Platform, PostStatus } from "@/lib/sample-data";

export const PLATFORM_NAMES: Record<Platform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};

const PLATFORM_SHORT: Record<Platform, { short: string; className: string }> = {
  facebook: { short: "FB", className: "bg-[#e7f0fe] text-[#0b5ccb]" },
  instagram: { short: "IG", className: "bg-[#fde7ef] text-[#b0124e]" },
  tiktok: { short: "TT", className: "bg-[#eceaf1] text-foreground" },
  youtube: { short: "YT", className: "bg-[#fde4e4] text-[#b10f0f]" },
};

export function PlatformBadges({ platforms }: { platforms: Platform[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={platforms.map((p) => PLATFORM_NAMES[p]).join(", ")}>
      {platforms.map((p) => (
        <li
          key={p}
          title={PLATFORM_NAMES[p]}
          aria-hidden="true"
          className={cn("rounded-md px-2 py-0.5 text-xs font-bold", PLATFORM_SHORT[p].className)}
        >
          {PLATFORM_SHORT[p].short}
        </li>
      ))}
    </ul>
  );
}

const STATUS: Record<PostStatus | "connected" | "reconnect", { label: string; className: string }> = {
  scheduled: { label: "Scheduled", className: "bg-progress-bg text-progress" },
  publishing: { label: "Publishing", className: "bg-progress-bg text-progress" },
  live: { label: "Live", className: "bg-live-bg text-live" },
  failed: { label: "Failed", className: "bg-failed-bg text-failed" },
  connected: { label: "Connected", className: "bg-live-bg text-live" },
  reconnect: { label: "Reconnect", className: "bg-action-bg text-action" },
};

/** A status always shows its word, never only its colour. */
export function StatusBadge({ status }: { status: keyof typeof STATUS }) {
  const { label, className } = STATUS[status];
  return (
    <span className={cn("inline-flex rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap", className)}>
      {label}
    </span>
  );
}
