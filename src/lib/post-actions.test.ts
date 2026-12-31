import { describe, expect, it } from "vitest";
import type { PostView, TargetView } from "@/lib/api-types";
import { fitPhoto, fitPreview } from "@/lib/photos";
import { buttonsFor, isTryingAgain, mergePosts } from "@/lib/post-actions";
import { waitBeforeLook } from "@/lib/use-look-again";

const target = (more: Partial<TargetView>): TargetView => ({
  id: "t",
  accountId: "a",
  platform: "tiktok",
  accountName: "Test",
  status: "SCHEDULED",
  reason: null,
  link: null,
  onlyMe: false,
  scheduledAt: null,
  runAt: null,
  publishedAt: null,
  ...more,
});
const files = { filesDeleted: false };

describe("buttons of a post", () => {
  it("asks to look first when the post may be there already", () => {
    const b = buttonsFor(target({ status: "NEEDS_ACTION", reason: "maybe_posted" }), files);
    expect(b).toMatchObject({ lookFirst: true, postNow: null, changeTime: null, cancel: false });
  });

  it("offers Retry after a failure, but not when the files are deleted or the post itself is refused", () => {
    expect(buttonsFor(target({ status: "FAILED", reason: "platform_down" }), files).postNow).toBe("retry");
    expect(
      buttonsFor(target({ status: "FAILED", reason: "platform_down" }), { filesDeleted: true }).postNow,
    ).toBeNull();
    expect(buttonsFor(target({ status: "FAILED", reason: "content_rejected" }), files)).toMatchObject({
      postNow: null,
      newPost: true,
    });
  });

  it("sends the creator to Accounts when the connection has ended", () => {
    const b = buttonsFor(target({ status: "NEEDS_ACTION", reason: "reconnect" }), files);
    expect(b).toMatchObject({ toAccounts: true, postNow: "postNow", changeTime: "postLater", cancel: true });
  });

  it("has no buttons for a post that is live or being published", () => {
    for (const status of ["LIVE", "PUBLISHING", "CANCELED"] as const) {
      expect(Object.values(buttonsFor(target({ status }), files)).filter(Boolean)).toEqual([]);
    }
  });

  it("says that it tries again only while the next try is in the future", () => {
    const runAt = "2026-12-28T12:00:00.000Z";
    const queued = target({ status: "QUEUED", runAt });
    expect(isTryingAgain(queued, Date.parse(runAt) - 60_000)).toBe(true);
    expect(isTryingAgain(queued, Date.parse(runAt) + 1)).toBe(false);
  });
});

it("keeps the newest answer for each post, newest post first", () => {
  const post = (id: string, createdAt: string, caption = "") => ({ id, createdAt, caption }) as PostView;
  const merged = mergePosts(
    [post("a", "2026-01-01"), post("b", "2026-01-02")],
    [post("a", "2026-01-01", "new"), post("c", "2026-01-03")],
  );
  expect(merged.map((p) => p.id + p.caption)).toEqual(["c", "b", "anew"]);
  // Nothing new: the very same list, so the screen isn't drawn again.
  expect(mergePosts(merged, [post("b", "2026-01-02")])).toBe(merged);
});

it("asks less often when a post takes long", () => {
  expect([0, 59_000, 60_000, 299_000, 300_000].map(waitBeforeLook)).toEqual([5_000, 5_000, 15_000, 15_000, 30_000]);
});

it("makes a photo fit in 1080×1920 or 1920×1080, and never bigger", () => {
  expect(fitPhoto(3000, 4000)).toEqual({ width: 1080, height: 1440 });
  expect(fitPhoto(4000, 3000)).toEqual({ width: 1440, height: 1080 });
  expect(fitPhoto(500, 500)).toEqual({ width: 500, height: 500 });
  expect(fitPreview(1080, 1440)).toEqual({ width: 320, height: 427 });
  expect(fitPreview(200, 300)).toEqual({ width: 200, height: 300 });
});
