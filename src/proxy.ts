import { NextResponse, type NextRequest } from "next/server";
import { countRequest, visitorAddress } from "@/server/limits";

// Runs before every page and API call: one visitor can't keep the whole server busy.

const PAGE = `<!doctype html>
<html lang="km">
<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>PostOne</title>
<body style="font:18px/1.7 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1.25rem">
<p>សំណើច្រើនពេក។ សូមរង់ចាំមួយនាទី រួចសាកម្ដងទៀត។</p>
<p lang="en">Too many requests. Wait a minute, then try again.</p>
</body>
</html>`;

export async function proxy(request: NextRequest) {
  const { allowed, retryAfter } = await countRequest("everything", visitorAddress(request.headers));
  if (allowed) return NextResponse.next();
  const headers = { "Retry-After": String(retryAfter), "Cache-Control": "no-store" };
  return request.nextUrl.pathname.startsWith("/api/")
    ? NextResponse.json({ error: { key: "tooManyRequests" } }, { status: 429, headers })
    : new NextResponse(PAGE, { status: 429, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}

// Scripts, styles and fonts cost nothing, and one page loads many of them.
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
