import "server-only";

import { endAccess } from "@/core/access/expire";
import { alertLong, emailCreators } from "@/core/alerts/alerts";
import { finishDeletions } from "@/core/deletion/deletion";
import { beat } from "@/core/health";
import { cleanUpFiles } from "@/core/media/media";
import { expireOldPosts, queueDuePosts } from "@/core/posts/schedule";
import { log } from "@/server/log";

/** One part that fails must not stop the others: a problem with email must never stop posting. */
async function each(parts: Record<string, () => Promise<unknown>>) {
  for (const [name, run] of Object.entries(parts)) {
    try {
      await run();
    } catch (e) {
      const code = e instanceof Error && "code" in e ? String(e.code) : undefined;
      log.error({ part: name, error: e instanceof Error ? e.name : "", code }, "part of the job failed");
    }
  }
}

export const everyMinute = () => each({ queueDuePosts: () => queueDuePosts(), beat: () => beat() });

export const messages = () =>
  each({
    alertLong: () => alertLong(),
    endAccess: () => endAccess(),
    emailCreators: () => emailCreators(),
    finishDeletions: () => finishDeletions(),
  });

export const everyHour = () =>
  each({
    expireOldPosts: () => expireOldPosts(),
    cleanUpFiles: () => cleanUpFiles(),
  });
