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

You need Node.js, Docker Desktop (running) and Git.

```powershell
npx -y pnpm@12.29.0 install
copy .env.example .env.local     # then fill in UPLOAD_POST_API_KEY
npx -y pnpm@12.29.0 db:up        # PostgreSQL 18.7 on port 5440, Redis 8.12.2 on port 6390
npx -y pnpm@12.29.0 db:migrate   # creates or updates the tables
npx -y pnpm@12.29.0 dev          # http://127.0.0.1:5000
npx -y pnpm@12.29.0 worker:dev   # in a second window: the worker
```

`http://127.0.0.1:5000/api/health` says whether the database and Redis answer. Stop the databases with
`docker compose stop`. They keep their data.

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

| Folder           | What                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| `src/app`        | Screens and API routes                                                                             |
| `src/core`       | Business rules. Screens and API routes call only this                                              |
| `src/platforms`  | What Facebook, TikTok and Telegram allow                                                           |
| `src/connectors` | How we reach them: `upload-post/` and `fake/`. Only `upload-post/` knows Upload-Post's field names |
| `src/db`         | Tables (`schema.ts`) and database changes (`migrations/`)                                          |
| `src/server`     | Settings, logs, Redis and file storage. Server only                                                |
| `src/worker`     | The worker: runs all the time, next to the web app                                                 |

## Checks

The same checks run on GitHub for every pull request (`.github/workflows/checks.yml`). Tests use the fake
connector: they never post and never use a real key.

```powershell
npx -y pnpm@12.29.0 format:check
npx -y pnpm@12.29.0 lint
npx -y pnpm@12.29.0 typecheck
npx -y pnpm@12.29.0 test
npx -y pnpm@12.29.0 build
npx -y pnpm@12.29.0 worker:build
```

## Before the first push

Turn on the guard that stops a push to `main` (once on each computer):

```powershell
git config core.hooksPath .githooks
```

A database change goes in two merges: first add, later remove (Branch Rules, section 7). Make one with
`pnpm db:generate --name=what-changed` after changing `src/db/schema.ts`.
