# PostOne

Post one video, photos or text to a Facebook Page, TikTok and a Telegram channel at once.
The plan, decisions and architecture are in the `Post-one-document` repository.

## What works now

- **Accounts** (`/accounts`): connect Facebook and TikTok on Upload-Post's page, and Telegram with your own bot.
- **New post** (`/compose`): video, photos or text, a caption, and where to post. "Post now" only.
- Each platform's rules are checked before sending, in the browser and again on the server (`src/platforms`).
- Results appear by themselves: Publishing, Live with a link, Needs you, or Failed with Retry.

Not built yet: log in, database, scheduling, R2 storage and the worker. Until then, files go from the browser
through this server to Upload-Post, and nothing is saved.

## Start

```powershell
npx -y pnpm@12.29.0 install
copy .env.example .env.local     # then fill in UPLOAD_POST_API_KEY
npx -y pnpm@12.29.0 dev          # http://127.0.0.1:5000
```

Start the dev server from PowerShell. Started from a background Git Bash shell, Turbopack's CSS step can fail
with Windows error `0xc0000142`.

**Try it without posting anything:** set `POSTONE_CONNECTOR=fake` before `pnpm dev`. Put `#fail` in a caption to
see a failure, or `#maybe` for "no clear answer".

```powershell
$env:POSTONE_CONNECTOR = "fake"; npx -y pnpm@12.29.0 dev
```

## Safety

- The Upload-Post key stays on the server (`src/connectors/upload-post/client.ts`). It can post for every
  connected account: never put it in Git or in the browser.
- There is no log in yet, so the dev server listens on `127.0.0.1` only, and the API refuses calls from other
  websites.
- Captions and files are never logged.

## Folders

| Folder | What |
|---|---|
| `src/app` | Screens and API routes |
| `src/core` | Business rules. Screens and API routes call only this |
| `src/platforms` | What Facebook, TikTok and Telegram allow |
| `src/connectors` | How we reach them: `upload-post/` and `fake/`. Only `upload-post/` knows Upload-Post's field names |

## Checks

```powershell
npx -y pnpm@12.29.0 lint
npx -y pnpm@12.29.0 build
```
