import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/core/access/session";
import { listInvitations, overview } from "@/core/admin/queries";
import { Empty, Mark, PageTitle, showDay } from "../../_components/parts";
import { CancelInvitation, InviteForm } from "./invite-form";

const STATUS = { used: ["good", "Joined"], open: ["action", "Open"], ended: ["quiet", "Ended"] } as const;

export default async function InvitationsPage() {
  await requireAdmin();
  const [now, invitations] = await Promise.all([overview(), listInvitations()]);
  return (
    <>
      <PageTitle title="Invitations" text={`${now.placesUsed} of ${now.places} places used.`} />
      <InviteForm />
      <Card className="py-3">
        {invitations.length === 0 ? (
          <Empty>No invitations yet.</Empty>
        ) : (
          <Table className="min-w-[640px] text-[15px]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Email</TableHead>
                <TableHead>Trial</TableHead>
                <TableHead>Link works until</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-6" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {invitations.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="py-3 pl-6 font-semibold">{i.email}</TableCell>
                  <TableCell>{i.role === "admin" ? "Admin" : `${i.trialDays} days`}</TableCell>
                  <TableCell>{showDay(i.expiresAt)}</TableCell>
                  <TableCell>
                    <Mark tone={STATUS[i.status][0]}>{STATUS[i.status][1]}</Mark>
                  </TableCell>
                  <TableCell className="pr-6">{i.status === "open" && <CancelInvitation id={i.id} />}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );
}
