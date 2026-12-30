import "server-only";

import { MINUTE } from "@/lib/time";
import { accessToken } from "../tokens";
import {
  ConnectorError,
  type AccountRef,
  type Failure,
  type PublishAnswer,
  type PublishRequest,
  type PublishResult,
  type PublisherConnector,
} from "../types";
import { call, NoAnswerError, TelegramError, TOKEN, type NamedFile } from "./client";

// Telegram channels and groups, each through the creator's own bot. PostOne needs no key of its own.
// Checked against core.telegram.org (Bot API 10.5) on 29 December 2026, not yet with a real bot.
//
// Telegram can't tell a bot what became of a message. The saved ID of an attempt is:
//   sending         from right before the one call that posts, until its answer
//   sent:<link>     after the answer. The link can be empty: a small group has none
// So "sending" without an answer means: the creator must look.

const SEND_MS = 10 * MINUTE;
const NO_END = new Date("2100-01-01T00:00:00Z");
/** Telegram writes the ID of a channel or big group as -100 and then the ID that is in its links. */
const LINK_ID = 1_000_000_000_000;

type Chat = { id: number; type: "private" | "group" | "supergroup" | "channel"; title?: string; username?: string };
type Member = Record<string, unknown> & { status: string };
type Message = { message_id: number; chat: Chat };

function failureFor(e: unknown): Failure {
  if (e instanceof ConnectorError) return e.failure;
  if (e instanceof NoAnswerError) {
    return { group: "temporary", reason: "platform_down", code: e.storage ? "storage_unavailable" : "no_answer" };
  }
  if (!(e instanceof TelegramError)) return { group: "unknown", reason: "unknown" };
  const { status, refused, message: code } = e;
  if (status >= 500 || status === 429) return { group: "temporary", reason: "platform_down", code };
  if (status === 413 || refused === "file") return { group: "content", reason: "file_problem", code };
  // A new token, a removed bot, or a bot that may not post any more.
  if ([401, 403, 404].includes(status) || refused === "chat" || refused === "rights") {
    return { group: "connection", reason: "reconnect", code };
  }
  if (refused === "text") return { group: "content", reason: "content_rejected", code };
  return { group: "unknown", reason: "unknown", code };
}

/** False: it may have been posted. */
function isCertain(e: unknown): boolean {
  if (e instanceof NoAnswerError) return !e.complete;
  return e instanceof TelegramError && e.status < 500 && (e.refused !== null || e.status === 413);
}

const refuse = (code: string) => new ConnectorError({ group: "connection", reason: "reconnect", code });

/** "@name", a link to the channel, a link to a message in a private one, or the ID itself. */
export function readChat(input: string): string | null {
  const text = input.trim().replace(/^(https?:\/\/)?(www\.)?(t|telegram)\.me\//i, "");
  if (/^-\d{5,16}$/.test(text)) return text;
  const inside = /^c\/(\d{5,13})(\/|$)/.exec(text)?.[1];
  if (inside) return String(-(LINK_ID + Number(inside)));
  const name = /^@?([a-z]\w{3,31})(\/\d+)*\/?$/i.exec(text)?.[1];
  return name ? `@${name}` : null;
}

function mayPost(chat: Chat, m: Member): boolean {
  if (chat.type === "channel") return m.status === "administrator" && m.can_post_messages === true;
  if (m.status === "restricted") {
    return Boolean(m.is_member && m.can_send_messages && m.can_send_photos && m.can_send_videos);
  }
  return m.status === "administrator" || m.status === "member";
}

/** The part after t.me/, or nothing for a small group: its messages have no link. */
export function linkOf({ message_id, chat }: Message): string {
  if (chat.username) return `${chat.username}/${message_id}`;
  return chat.id < -LINK_ID ? `c/${-chat.id - LINK_ID}/${message_id}` : "";
}

type Call = { method: string; fields: Record<string, string | number | boolean>; files: NamedFile[] };

function messageFor({ kind, caption, files, video, account }: PublishRequest): Call {
  const to = { chat_id: account.externalId };
  const text = caption && { caption };
  if (kind === "text") return { method: "sendMessage", fields: { ...to, text: caption }, files: [] };
  if (kind === "video") {
    const [file] = files;
    return {
      method: "sendVideo",
      fields: {
        ...to,
        ...text,
        ...(video && { width: video.width, height: video.height, duration: Math.round(video.seconds) }),
        supports_streaming: true,
      },
      files: [{ field: "video", fileName: file.mimeType === "video/quicktime" ? "video.mov" : "video.mp4", file }],
    };
  }
  if (files.length === 1) {
    return {
      method: "sendPhoto",
      fields: { ...to, ...text },
      files: [{ field: "photo", fileName: "photo.jpg", file: files[0] }],
    };
  }
  // An album shows the caption of its first photo.
  const media = files.map((_, i) => ({ type: "photo", media: `attach://photo${i}`, ...(i === 0 && text) }));
  return {
    method: "sendMediaGroup",
    fields: { ...to, media: JSON.stringify(media) },
    files: files.map((file, i) => ({ field: `photo${i}`, fileName: `photo${i}.jpg`, file })),
  };
}

const tokenOf = (account: AccountRef) =>
  accessToken(account.id, async () => {
    throw refuse("no_token");
  });

export const telegramConnector: PublisherConnector = {
  platforms: () => ["telegram"],
  sendLimitMs: SEND_MS + 5 * MINUTE,

  // Telegram has no page where a creator logs in: see connectBot.
  connectUrl() {
    throw new ConnectorError({ group: "ours", reason: "our_problem", code: "no_log_in_page" });
  },
  async finishConnect() {
    throw new ConnectorError({ group: "ours", reason: "our_problem", code: "no_log_in_page" });
  },

  async connectBot(input) {
    const token = input.token.trim();
    if (!TOKEN.test(token)) throw refuse("bot_token");
    const chatId = readChat(input.chat);
    if (!chatId) throw refuse("bot_chat");
    /** Telegram's "no" at this step has one clear meaning for the creator. */
    const ask = async <T>(meaning: string, method: string, fields = {}) => {
      try {
        return await call<T>(token, method, fields);
      } catch (e) {
        const failure = failureFor(e);
        throw failure.group === "temporary" ? new ConnectorError(failure) : refuse(meaning);
      }
    };
    const bot = await ask<{ id: number }>("bot_token", "getMe");
    const chat = await ask<Chat>("bot_chat", "getChat", { chat_id: chatId });
    if (chat.type === "private") throw refuse("bot_chat");
    const member = await ask<Member>("bot_rights", "getChatMember", { chat_id: chat.id, user_id: bot.id });
    if (!mayPost(chat, member)) throw refuse("bot_rights");
    return {
      externalId: String(chat.id),
      name: [chat.title, chat.username && `@${chat.username}`].filter(Boolean).join(" ") || "Telegram",
      tokens: { access: token, refresh: token, accessEndsAt: NO_END, refreshEndsAt: NO_END },
    };
  },

  getOptions: async () => ({}),

  async publish(req): Promise<PublishAnswer> {
    let token: string;
    try {
      token = await tokenOf(req.account);
    } catch (e) {
      return { kind: "failed", ...failureFor(e) };
    }
    const { method, fields, files } = messageFor(req);
    await req.starts("sending");
    let answer: Message | Message[];
    try {
      answer = await call(token, method, fields, files, files.length ? SEND_MS : undefined);
    } catch (e) {
      return isCertain(e) ? { kind: "failed", ...failureFor(e) } : { kind: "unknown" };
    }
    await req.starts(`sent:${linkOf(Array.isArray(answer) ? answer[0] : answer)}`);
    return { kind: "accepted" };
  },

  async getResult({ remoteId }): Promise<PublishResult> {
    if (!remoteId) return { state: "not_found" };
    if (remoteId.startsWith("sent:")) {
      const link = remoteId.slice("sent:".length);
      return { state: "live", url: link ? `https://t.me/${link}` : undefined };
    }
    // Asking again never gives a better answer, so the creator looks now and not in 20 hours.
    return { state: "failed", group: "maybe_posted", reason: "maybe_posted", code: "no_answer" };
  },

  /** The bot belongs to the creator and may do other things in the channel. We only forget its token. */
  disconnect: async () => {},
};
