import Link from "next/link";
import { Logo } from "@/components/logo";
import { requireAdmin } from "@/core/access/session";

const NAV = [
  ["/admin", "Creators"],
  ["/admin/invitations", "Invitations"],
  ["/admin/posts", "Problem posts"],
  ["/admin/payments", "Payments"],
  ["/admin/emails", "Email problems"],
  ["/app", "My posts"],
] as const;

// Every page below checks again: a layout doesn't run again when you move between pages.
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <header className="bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3">
          <Logo className="text-white" />
          <nav aria-label="Admin" className="flex flex-wrap gap-1">
            {NAV.map(([href, label]) => (
              <Link
                key={href}
                href={href}
                className="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex min-h-11 items-center rounded-xl px-3.5 text-[15px] font-medium"
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8">{children}</main>
    </>
  );
}
