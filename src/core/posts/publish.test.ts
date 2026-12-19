import { describe, expect, it } from "vitest";
import { InvalidPostError, publishNow } from "./publish";

// Runs with the fake connector (vitest.config.ts): nothing is posted.

const videoFile = () => new File(["fake"], "v.mp4", { type: "video/mp4" });

describe("post now", () => {
  it("gives each account its own attempt ID", async () => {
    const outcomes = await publishNow(
      {
        kind: "video",
        caption: "សួស្តី",
        video: { width: 1080, height: 1920, seconds: 12 },
        targets: [
          { platform: "facebook", options: { pageId: "1001" } },
          { platform: "telegram", options: {} },
        ],
      },
      [videoFile()],
    );
    expect(outcomes.map((o) => o.answer.kind)).toEqual(["accepted", "accepted"]);
    expect(outcomes[0].attemptId).not.toEqual(outcomes[1].attemptId);
  });

  it("refuses a TikTok target without a privacy choice, and still sends the others", async () => {
    const outcomes = await publishNow(
      {
        kind: "video",
        caption: "hi",
        video: { width: 1080, height: 1920, seconds: 12 },
        targets: [
          { platform: "tiktok", options: { privacy: "", allowComments: false, allowDuet: false, allowStitch: false } },
          { platform: "telegram", options: {} },
        ],
      },
      [videoFile()],
    );
    expect(outcomes[0]).toMatchObject({ platform: "tiktok", answer: { kind: "refused" } });
    expect(outcomes[0].attemptId).toBeUndefined();
    expect(outcomes[1].answer.kind).toBe("accepted");
  });

  it("refuses a video post without a video", async () => {
    await expect(
      publishNow({ kind: "video", caption: "", targets: [{ platform: "telegram", options: {} }] }, []),
    ).rejects.toBeInstanceOf(InvalidPostError);
  });

  it("refuses the same place twice", async () => {
    const outcomes = await publishNow(
      {
        kind: "text",
        caption: "hi",
        targets: [
          { platform: "telegram", options: {} },
          { platform: "telegram", options: {} },
        ],
      },
      [],
    );
    expect(outcomes[1].answer.kind).toBe("refused");
  });
});
