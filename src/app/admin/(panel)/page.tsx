import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/core/access/session";
import { listCreators, overview } from "@/core/admin/queries";
import { Mark, PageTitle, showDay, showTime } from "../_components/parts";
import { CreatorActions } from "./creator-actions";

export default async function CreatorsPage() {
  await requireAdmin();
  const [now, creators] = await Promise.all([overview(), listCreators()]);

  return (
    <>
      <PageTitle title="Creators" text="Who has a place, and until when. Never what they post." />
      <section aria-label="Now" className="grid gap-5 sm:grid-cols-2">
        <Card className="gap-1 px-5">
          <p className="text-muted-foreground text-[15px] font-medium">Places used, with open invitations</p>
          <p className="text-3xl font-bold">
            {now.placesUsed} of {now.places}
          </p>
        </Card>
        <Card className="gap-2 px-5">
          <p className="text-muted-foreground text-[15px] font-medium">Worker, sends the posts</p>
          <p className="flex flex-wrap items-center gap-3 text-[15px]">
            {now.workerRuns ? <Mark tone="good">Running</Mark> : <Mark tone="bad">Not running</Mark>}
            Last seen: {showTime(now.workerSeenAt)}
          </p>
        </Card>
      </section>

      <Card className="py-3">
        <Table className="min-w-[860px] text-[15px]">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-6">Creator</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead>Trial ends</TableHead>
              <TableHead>Paid until</TableHead>
              <TableHead>Access</TableHead>
              <TableHead className="pr-6">Change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {creators.map((c) => (
              <TableRow key={c.workspaceId} className="align-top">
                <TableCell className="py-3 pl-6">
                  <p className="font-semibold">{c.name}</p>
                  <p className="text-muted-foreground text-sm">{c.email}</p>
                </TableCell>
                <TableCell className="py-3">{showDay(c.joinedAt)}</TableCell>
                <TableCell className="py-3">{c.trialEndsAt ? showDay(c.trialEndsAt) : "No limit"}</TableCell>
                <TableCell className="py-3">{showDay(c.paidUntil)}</TableCell>
                <TableCell className="py-3">
                  {c.deleting ? (
                    <Mark tone="quiet">Deleting</Mark>
                  ) : c.hasAccess ? (
                    <Mark tone="good">Open</Mark>
                  ) : (
                    <Mark tone="action">Ended</Mark>
                  )}
                </TableCell>
                <TableCell className="py-3 pr-6 whitespace-normal">
                  {c.trialEndsAt && !c.deleting && <CreatorActions workspaceId={c.workspaceId} name={c.name} />}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
