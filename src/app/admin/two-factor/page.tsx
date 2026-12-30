import { notFound, redirect } from "next/navigation";
import { getCreator, readUser } from "@/core/access/session";
import { PageTitle } from "../_components/parts";
import { TwoFactorSetup } from "./setup";

// The only admin screen that opens before two-factor is on. It shows no data.
export default async function TwoFactorPage() {
  const creator = await getCreator();
  if (!creator) redirect("/login?next=/admin/two-factor");
  if (creator.role !== "admin") notFound();
  if ((await readUser())?.twoFactorEnabled) redirect("/admin");
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-6 px-5 py-10">
      <PageTitle
        title="Protect the admin page"
        text="The admin page needs a code from your phone as well as your password. You need an authenticator app, for example Google Authenticator."
      />
      <TwoFactorSetup />
    </main>
  );
}
