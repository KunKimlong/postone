import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PLATFORM_NAMES, PlatformBadges, StatusBadge } from "@/components/post-badges";
import { accounts, business, posts, stats, viewsByPlatform } from "@/lib/sample-data";

export const metadata: Metadata = { title: "Dashboard · PostOne" };

const compact = new Intl.NumberFormat("en", { notation: "compact" });

export default function DashboardPage() {
  const maxViews = Math.max(...viewsByPlatform.map((v) => v.views));

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        <div className="mr-auto">
          <p className="text-muted-foreground text-[15px] font-medium">{business.name}</p>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        </div>
        <Link href="/compose" className={cn(buttonVariants({ size: "lg" }), "h-11 px-5 text-base font-bold")}>
          <Plus className="size-5" aria-hidden="true" />
          New post
        </Link>
        <span
          className="bg-secondary text-secondary-foreground grid size-11 place-items-center rounded-full text-[15px] font-bold"
          aria-label={`Signed in as ${business.name}`}
        >
          {business.initials}
        </span>
      </header>

      <section aria-label="This week" className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="gap-1 px-5 py-5">
            <p className="text-muted-foreground text-[15px] font-medium">{s.label}</p>
            <p className="text-4xl font-bold tracking-tight">{s.value}</p>
            <p className={cn("text-sm font-semibold", s.tone === "good" ? "text-live" : "text-failed")}>{s.change}</p>
          </Card>
        ))}
      </section>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="py-5">
          <CardHeader className="px-6">
            <CardTitle className="text-xl font-bold">
              <h2>Upcoming &amp; recent</h2>
            </CardTitle>
            <CardAction>
              <span className="text-muted-foreground text-sm font-semibold">Calendar soon</span>
            </CardAction>
          </CardHeader>
          <CardContent className="px-6">
            <Table className="min-w-[600px] text-[15px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-muted-foreground w-[40%]">Post</TableHead>
                  <TableHead className="text-muted-foreground w-[17%]">When</TableHead>
                  <TableHead className="text-muted-foreground w-[27%]">Platforms</TableHead>
                  <TableHead className="text-muted-foreground w-[16%]">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {posts.map((post) => (
                  <TableRow key={post.id}>
                    <TableCell className="py-4 font-semibold whitespace-normal">{post.title}</TableCell>
                    <TableCell className="text-muted-foreground py-4">{post.when}</TableCell>
                    <TableCell className="py-4">
                      <PlatformBadges platforms={post.platforms} />
                    </TableCell>
                    <TableCell className="py-4">
                      <StatusBadge status={post.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="py-5">
            <CardHeader className="px-6">
              <CardTitle className="text-lg font-bold">
                <h2>
                  Views by platform <span className="text-muted-foreground font-medium">(7 days)</span>
                </h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3.5 px-6 text-[15px]">
              {viewsByPlatform.map(({ platform, views }) => (
                <div key={platform} className="flex items-center gap-3">
                  <span className="text-muted-foreground w-20 font-medium">{PLATFORM_NAMES[platform]}</span>
                  <span className="bg-muted h-5 flex-1 rounded-md">
                    <span
                      className="bg-primary block h-5 rounded-md"
                      style={{ width: `${Math.round((views / maxViews) * 100)}%` }}
                    />
                  </span>
                  <b className="w-10 text-right">{compact.format(views)}</b>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="py-5">
            <CardHeader className="px-6">
              <CardTitle className="text-lg font-bold">
                <h2>Account health</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col px-6">
              {accounts.map((a) => (
                <div key={a.id} className="flex min-h-14 items-center gap-3">
                  <div className="flex-1">
                    <p className="text-[15px] font-semibold">{a.name}</p>
                    <p className="text-muted-foreground text-[13px]">{PLATFORM_NAMES[a.platform]}</p>
                  </div>
                  {a.status === "reconnect" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-action bg-action-bg text-action hover:bg-action-bg/70 hover:text-action h-9 rounded-full px-3.5 text-xs font-bold"
                    >
                      Reconnect
                    </Button>
                  ) : (
                    <StatusBadge status={a.status} />
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <p className="text-muted-foreground text-sm">
        Sample data. Real numbers come once the database and posting are built.
      </p>
    </div>
  );
}
