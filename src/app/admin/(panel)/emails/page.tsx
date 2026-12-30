import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/core/access/session";
import { listEmailProblems } from "@/core/admin/queries";
import { Empty, PageTitle, showTime } from "../../_components/parts";

export default async function EmailProblemsPage() {
  await requireAdmin();
  const emails = await listEmailProblems();
  return (
    <>
      <PageTitle title="Email problems" text="Emails that could not be sent in the last 30 days." />
      <Card className="py-3">
        {emails.length === 0 ? (
          <Empty>No problems.</Empty>
        ) : (
          <Table className="min-w-[600px] text-[15px]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Time</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead className="pr-6">Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {emails.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="py-3 pl-6">{showTime(e.createdAt)}</TableCell>
                  <TableCell>{e.toEmail}</TableCell>
                  <TableCell>{e.kind.replaceAll("_", " ")}</TableCell>
                  <TableCell className="pr-6">{e.problem}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );
}
