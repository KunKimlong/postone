import "server-only";

import { fakeConnector } from "./fake";
import type { PublisherConnector } from "./types";
import { uploadPostConnector } from "./upload-post";
import { reasonFor } from "./upload-post/errors";

export type * from "./types";

/** The connector in use. Later, our own direct connectors are added here. */
export const connector: PublisherConnector =
  process.env.POSTONE_CONNECTOR === "fake" ? fakeConnector : uploadPostConnector;

/** A plain reason for an error thrown by the connector, safe to show to the creator. */
export function explainError(e: unknown): string {
  return reasonFor(e).reason;
}
