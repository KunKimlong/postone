import type { Metadata } from "next";
import { AccountsPanel } from "@/components/accounts-panel";
import { business } from "@/lib/sample-data";

export const metadata: Metadata = { title: "Accounts · PostOne" };

export default function AccountsPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <p className="text-[15px] font-medium text-muted-foreground">{business.name}</p>
        <h1 className="text-3xl font-bold tracking-tight">Accounts</h1>
      </header>
      <AccountsPanel />
    </div>
  );
}
