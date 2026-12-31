import { cn } from "cn";
import { TIME_ZONE } from "@/lib/time";

export const adminInput =
  "h-10 rounded-lg border border-input bg-card px-3 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring";

const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, dateStyle: "medium" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, dateStyle: "medium", timeStyle: "short" });
export const showDay = (d: Date | null) => (d ? dayFormat.format(d) : "–");
export const showTime = (d: Date | null) => (d ? timeFormat.format(d) : "–");

const TONES = {
  good: "bg-live-bg text-live",
  bad: "bg-failed-bg text-failed",
  action: "bg-action-bg text-action",
  quiet: "bg-muted text-muted-foreground",
};

export function Mark({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap", TONES[tone])}>
      {children}
    </span>
  );
}

export function PageTitle({ title, text }: { title: string; text?: string }) {
  return (
    <header>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {text && <p className="text-muted-foreground mt-1 text-[15px]">{text}</p>}
    </header>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="text-muted-foreground px-6 text-[15px]">{children}</p>
);
