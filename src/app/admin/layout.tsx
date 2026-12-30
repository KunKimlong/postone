import type { Metadata } from "next";

export const metadata: Metadata = { title: "Admin · PostOne", robots: { index: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div lang="en" className="flex flex-1 flex-col">
      {children}
    </div>
  );
}
