import { AppSidebar } from "@/components/app-sidebar";
import { business } from "@/lib/sample-data";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <AppSidebar accountsUsed={business.accountsUsed} accountsLimit={business.accountsLimit} />
      <main className="min-w-0 flex-1 px-5 py-8 md:px-10">{children}</main>
    </div>
  );
}
