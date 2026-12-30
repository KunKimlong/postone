import { useId } from "react";
import { cn } from "cn";

export function PageTitle({ children }: { children: React.ReactNode }) {
  return (
    <h1 className="text-[26px] leading-snug font-bold tracking-tight break-words sm:text-4xl sm:leading-tight">
      {children}
    </h1>
  );
}

/** One screen of the app. `wide` is for screens with columns on a computer, `sub` is the line under the title. */
export function Screen({
  title,
  sub,
  aside,
  wide = false,
  children,
}: {
  title: string;
  sub?: React.ReactNode;
  aside?: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("mx-auto flex w-full flex-col gap-6", wide ? "max-w-6xl" : "max-w-2xl")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <PageTitle>{title}</PageTitle>
          {sub && <div className="text-muted-foreground text-[15px] leading-relaxed">{sub}</div>}
        </div>
        {aside}
      </div>
      {children}
    </div>
  );
}

export const panel = "bg-card rounded-2xl";

/** A white box with a heading. */
export function Section({
  title,
  aside,
  className,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn(panel, "flex flex-col gap-4 p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-[17px] leading-snug font-bold">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
