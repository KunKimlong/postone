import { describe, expect, it } from "vitest";
import { NoAnswerError, UploadPostError } from "./client";
import { reasonFor } from "./errors";

describe("Upload-Post errors", () => {
  it("decides from error_code, not from the message", () => {
    const e = new UploadPostError(400, "account_reauth_required", "anything at all");
    expect(reasonFor(e)).toEqual({ reason: "Reconnect this account, then try again.", group: "needs_action" });
  });

  it("treats 'maybe posted' codes as needing the creator, never as a plain failure", () => {
    expect(reasonFor(new UploadPostError(500, "tiktok_publish_failed", "")).group).toBe("needs_action");
    expect(reasonFor(new UploadPostError(500, "upload_interrupted", "")).group).toBe("needs_action");
  });

  it("shows their message for a new, unknown code", () => {
    expect(reasonFor(new UploadPostError(400, "brand_new_code", "Something new")).reason).toBe("Something new");
  });

  it("explains a refused key", () => {
    expect(reasonFor(new UploadPostError(401, undefined, "Unauthorized")).reason).toBe(
      "Upload-Post refused the API key.",
    );
  });

  it("explains no answer", () => {
    expect(reasonFor(new NoAnswerError("x")).reason).toContain("did not answer");
  });
});
