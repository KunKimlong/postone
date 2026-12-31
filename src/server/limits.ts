import "server-only";

import { consume, type Rule } from "@/server/rate-limit";

// Every limit of the app in one place. `window` is in seconds. The log in API has its own rules in auth.ts.

const MINUTE = 60;
const HOUR = 60 * MINUTE;

export const LIMITS = {
  /**
   * Per IP address, for every page and API call together (proxy.ts). High on purpose: phones of one mobile
   * network can share an address.
   */
  everything: { window: MINUTE, max: 600 },

  // Per user. A route without its own limit uses "api".
  api: { window: MINUTE, max: 300 },
  newPost: { window: HOUR, max: 100 },
  changePost: { window: MINUTE, max: 60 },
  newUpload: { window: HOUR, max: 300 }, // every photo of a post is one upload
  connect: { window: 10 * MINUTE, max: 20 }, // calls the platform
  accountOptions: { window: MINUTE, max: 60 }, // calls the platform
  deleteAccount: { window: 15 * MINUTE, max: 10 }, // asks for the password
  apps: { window: MINUTE, max: 60 }, // questions of a connected app, all apps of one creator together
  admin: { window: 10 * MINUTE, max: 60 }, // an invitation sends an email

  /** Per IP address: nobody is logged in yet. */
  join: { window: MINUTE, max: 20 },
} satisfies Record<string, Rule>;

export type LimitName = keyof typeof LIMITS;

/** `who` is a user ID or an IP address. */
export const countRequest = (name: LimitName, who: string) => consume(`limit:${name}:${who}`, LIMITS[name]);

/**
 * The IP address of the visitor. Caddy sets the header and removes what the visitor sent. One home has a whole
 * IPv6 network (/64), so that counts as one address.
 */
export function visitorAddress(headers: Headers): string {
  const ip = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim().toLowerCase();
  if (!ip) return "local";
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (v4) return v4[1];
  if (!ip.includes(":")) return ip.slice(0, 45);
  const [start, end] = ip.split("::");
  const left = start.split(":").filter(Boolean);
  const right = end?.split(":").filter(Boolean) ?? [];
  const zeros = end === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(zeros).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => g.slice(0, 4).replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}
