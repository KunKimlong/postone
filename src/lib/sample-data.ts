// Sample data for the dashboard until the database exists.
// The numbers and names come from the dashboard mockup in Post-one-document.

export type Platform = "facebook" | "instagram" | "tiktok" | "youtube";
export type PostStatus = "scheduled" | "publishing" | "live" | "failed";
export type AccountStatus = "connected" | "reconnect";

export const business = {
  name: "Sokha Coffee",
  initials: "SK",
  accountsUsed: 7,
  accountsLimit: 10,
};

export const stats: { label: string; value: string; change: string; tone: "good" | "bad" }[] = [
  { label: "Posts this week", value: "24", change: "+6 vs last week", tone: "good" },
  { label: "Total views", value: "182K", change: "+18%", tone: "good" },
  { label: "Engagement rate", value: "6.4%", change: "+0.8 pts", tone: "good" },
  { label: "Failed posts", value: "1", change: "Needs action", tone: "bad" },
];

export const posts: { id: string; title: string; when: string; platforms: Platform[]; status: PostStatus }[] = [
  {
    id: "p1",
    title: "New iced latte, 20% off this weekend",
    when: "Today 19:00",
    platforms: ["facebook", "instagram", "tiktok"],
    status: "scheduled",
  },
  {
    id: "p2",
    title: "Behind the bar: how we roast",
    when: "Today 12:00",
    platforms: ["facebook", "instagram", "tiktok", "youtube"],
    status: "live",
  },
  {
    id: "p3",
    title: "Opening hours for Pchum Ben",
    when: "Yesterday",
    platforms: ["facebook", "instagram"],
    status: "live",
  },
  { id: "p4", title: "Customer story: Dara's order", when: "Yesterday", platforms: ["tiktok"], status: "failed" },
  {
    id: "p5",
    title: "Monday menu",
    when: "Mon 08:00",
    platforms: ["facebook", "instagram", "tiktok"],
    status: "scheduled",
  },
];

export const viewsByPlatform: { platform: Platform; views: number }[] = [
  { platform: "facebook", views: 82_000 },
  { platform: "tiktok", views: 47_000 },
  { platform: "instagram", views: 41_000 },
  { platform: "youtube", views: 12_000 },
];

export const accounts: { id: string; name: string; platform: Platform; status: AccountStatus }[] = [
  { id: "a1", name: "Sokha Coffee Page", platform: "facebook", status: "connected" },
  { id: "a2", name: "@sokha.coffee", platform: "instagram", status: "connected" },
  { id: "a3", name: "@sokhacoffee", platform: "tiktok", status: "connected" },
  { id: "a4", name: "Sokha Coffee TV", platform: "youtube", status: "reconnect" },
];
