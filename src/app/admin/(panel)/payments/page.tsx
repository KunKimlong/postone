import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/core/access/session";
import { listPayments } from "@/core/admin/queries";
import { Empty, PageTitle, showDay } from "../../_components/parts";

export default async function PaymentsPage() {
  await requireAdmin();
  const payments = await listPayments();
  return (
    <>
      <PageTitle title="Payments" text="Record a payment on the Creators page, after you see the money in the bank." />
      <Card className="py-3">
        {payments.length === 0 ? (
          <Empty>No payments yet.</Empty>
        ) : (
          <Table className="min-w-[600px] text-[15px]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Recorded</TableHead>
                <TableHead>From</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>KHQR reference</TableHead>
                <TableHead className="pr-6">Paid until</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="py-3 pl-6">{showDay(p.createdAt)}</TableCell>
                  <TableCell>{p.payerName}</TableCell>
                  <TableCell>
                    {(p.amountCents / 100).toFixed(2)} {p.currency}
                  </TableCell>
                  <TableCell>{p.khqrReference}</TableCell>
                  <TableCell className="pr-6">{showDay(p.paidUntil)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );
}
