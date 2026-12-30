import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/core/access/session";
import { listProblemPosts } from "@/core/admin/queries";
import { Empty, Mark, PageTitle, showTime } from "../../_components/parts";

const PLATFORM: Record<string, string> = {
  tiktok: "TikTok",
  youtube: "YouTube",
  facebook: "Facebook Page",
  telegram: "Telegram",
};

export default async function ProblemPostsPage() {
  await requireAdmin();
  const posts = await listProblemPosts();
  return (
    <>
      <PageTitle
        title="Problem posts"
        text="The last 30 days. If you need to see the post itself, ask the creator for a screenshot."
      />
      <Card className="py-3">
        {posts.length === 0 ? (
          <Empty>No problems.</Empty>
        ) : (
          <Table className="min-w-[860px] text-[15px]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Changed</TableHead>
                <TableHead>Creator</TableHead>
                <TableHead>Platform</TableHead>
                <TableHead>Planned</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="pr-6">Error code</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {posts.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="py-3 pl-6">{showTime(p.updatedAt)}</TableCell>
                  <TableCell>{p.email}</TableCell>
                  <TableCell>{PLATFORM[p.platform] ?? p.platform}</TableCell>
                  <TableCell>{showTime(p.scheduledAt)}</TableCell>
                  <TableCell>
                    {p.status === "FAILED" ? (
                      <Mark tone="bad">Failed</Mark>
                    ) : (
                      <Mark tone="action">Needs the creator</Mark>
                    )}
                  </TableCell>
                  <TableCell>{p.reason?.replaceAll("_", " ") ?? "–"}</TableCell>
                  <TableCell className="pr-6">
                    <code className="text-sm">{p.errorCode ?? "–"}</code>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );
}
