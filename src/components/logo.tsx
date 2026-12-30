import { cn } from "cn";

/** The PostOne mark (the Khmer number one as a speech bubble) and the word "PostOne". */
export function Logo({ small = false, className }: { small?: boolean; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <svg viewBox="0 -14 200 214" width={small ? 26 : 32} height={small ? 28 : 34} aria-hidden="true">
        <path
          fill="currentColor"
          d="M30 188H110A78 78 0 0 0 188 110V86A88 88 0 0 0 12 86A43 43 0 0 0 98 86A16 16 0 0 0 66 86A11 11 0 0 1 44 86A56 56 0 0 1 156 86V110A46 46 0 0 1 110 156H30A16 16 0 0 0 30 188Z"
        />
        <circle className="fill-chart-2" cx="87" cy="85" r="27" />
      </svg>
      <span className={cn("font-extrabold tracking-tight", small ? "text-xl" : "text-2xl")}>PostOne</span>
    </span>
  );
}
