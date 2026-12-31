import "server-only";

import { env } from "@/server/env";

// The one address that a creator gives to an app, so the app can read their posts (MCP).

/** Reading posts is the only permission there is. */
export const READ_SCOPE = "posts:read";
/** offline_access: the app doesn't ask the creator to log in again every hour. */
export const APP_LOGIN_SCOPES = [READ_SCOPE, "offline_access"];

export const appAddress = () => new URL("/api/mcp", env().APP_URL).toString();

/** Only this computer can open the address. */
export const onlyThisComputer = () => /^(127\.0\.0\.1|localhost|\[::1\])$/.test(new URL(env().APP_URL).hostname);

/** The log in for apps works only with https, or on your own computer. */
export const appsPossible = () => new URL(env().APP_URL).protocol === "https:" || onlyThisComputer();
