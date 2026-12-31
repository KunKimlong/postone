# PostOne

Post one video, photos or text to TikTok, YouTube, a Facebook Page and a Telegram channel at once: now, or at a time you
choose. The plan, decisions and architecture are in the `Post-one-document` repository.

## The three parts

| Part         | Address  | Who                                                                             |
| ------------ | -------- | ------------------------------------------------------------------------------- |
| Landing page | `/`      | Everyone: home, Privacy Policy, Terms, data deletion, log in                    |
| Dashboard    | `/app`   | Invited creators: accounts, new post, posts, settings. In Khmer and English     |
| Admin page   | `/admin` | Only Long, with a code from a phone app. It never shows a caption, file or link |

Creators can also connect their own app to read and analyse their posts (MCP, `/api/mcp`, code in `src/core/apps`). It can
only read. The address is in Settings. It needs https, or a program on the same computer.

A **worker** runs next to the web app. It sends the posts, checks the results, tries again after a temporary problem,
removes old files and sends the alerts.

## Start

You need Node.js 26.15.0, Docker Desktop (running) and Git. Use PowerShell: from a background Git Bash shell, the CSS step
can fail with Windows error `0xc0000142`.

```powershell
npx -y pnpm@12.29.0 install
copy .env.example .env.local     # then fill in AUTH_SECRET
npx -y pnpm@12.29.0 db:up        # PostgreSQL on port 5440, Redis on 6390, file storage on 8390
npx -y pnpm@12.29.0 db:migrate   # creates or updates the tables
npx -y pnpm@12.29.0 invite you@example.com --admin   # prints a link to sign up
npx -y pnpm@12.29.0 build        # again after every change in the code
npx -y pnpm@12.29.0 start        # http://127.0.0.1:5000
npx -y pnpm@12.29.0 worker:dev   # in a second window: without it, nothing is sent
```

The databases start again by themselves with Docker. Stop them with `docker compose stop`: they keep their data. `http://127.0.0.1:5000/api/health` says which parts
answer. Emails are not sent: they are saved as files in `.data/emails`.

**Invitations:** `pnpm invite name@example.com` gives a 14-day trial. Add `--trial-days 60` for the free beta.

## Try it without posting anything

`POSTONE_CONNECTOR=fake` in `.env.local` (the example has it) uses a made-up platform. Put one of these in a caption:

| Word     | What happens                       | Word       | What happens                        |
| -------- | ---------------------------------- | ---------- | ----------------------------------- |
| `#fail`  | The platform refuses it            | `#lost`    | No answer, and it never arrived     |
| `#busy`  | Fails once, then works             | `#limit`   | The daily limit is reached          |
| `#maybe` | No answer, but it was posted       | `#expired` | The account must be connected again |
| `#draft` | Lands as a draft in the TikTok app |            |                                     |

## Connect to the platforms

How to get every key, step by step: `Post-one-document/launch/14-Platform-Keys.md`. Put the keys into `.env.local`, with
`POSTONE_CONNECTOR=direct`, and restart both programs. A platform without keys can't be connected. All four are built and
tested with made-up answers, but not yet with a real key.

- **TikTok:** videos only, because photos need a domain that is proved to be ours. Before TikTok's approval, only the creator
  sees the posts.
- **YouTube:** videos only. Before Google has verified PostOne, at most 100 people can connect, and they see a warning.
- **Facebook:** text, photos, videos and Reels on Pages. Before Meta's approval, only people with a role in the app can
  connect a Page and see the posts.
- **Telegram:** needs no key: each creator connects their own bot on the Accounts page. Text, photos and videos to a channel or group. A bot can upload photos of 10 MB and videos of 50 MB.
  Telegram can't say what became of a message, so after a lost answer the creator is asked to look.

## Safety

- **No double posts.** Every attempt is saved before it is sent. TikTok posts only after the last piece of the video, so
  before that a new try is safe. After it, no answer means "check", never "send again". The database allows only one open attempt for each account of a post.
- **PostgreSQL keeps the schedule.** Redis only runs the jobs, so losing Redis loses no post.
- **A creator sees only their own data.** Every query in `src/core` needs the workspace.
- **The admin page can't read content.** It has its own database login, and PostgreSQL refuses it captions, titles, links
  and files (`src/db/admin-grants.ts`). A new column with content must stay out of that list.
- **Logs and alerts** hold only IDs, platform, status and error code.
- **The creators' permissions** are encrypted in the database (`src/server/seal.ts`). Only the
  `client.ts` of each platform in `src/connectors` reads its secret key.

## Folders

| Folder           | What                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `src/app`        | Screens and API routes                                                                                                    |
| `src/core`       | Business rules. Screens, API routes and the worker call only this                                                         |
| `src/platforms`  | What TikTok, YouTube, Facebook and Telegram allow                                                                         |
| `src/connectors` | How we reach them: `tiktok/`, `youtube/`, `facebook/`, `telegram/` and `fake/`. Only `tiktok/` knows TikTok's field names |
| `src/worker`     | The worker                                                                                                                |
| `src/db`         | Tables (`schema.ts`), database changes (`migrations/`) and the admin login's rights                                       |
| `src/server`     | Settings, logs, Redis, file storage, request limits (`limits.ts`) and the robot check. Server only                        |
| `src/messages`   | Every word on the screen, in Khmer and English                                                                            |
| `src/cli`        | The invitation command                                                                                                    |
| `e2e`            | The browser test                                                                                                          |
| `deploy`         | The server: containers, HTTPS, deploy, backup and restore. **Start with [deploy/README.md](deploy/README.md)**            |

## Checks

The same checks run on GitHub for every pull request (`.github/workflows/checks.yml`). The tests use the fake connector and
their own databases (`postone_test_…`): they never post, never use a real key and never touch your data.

```powershell
npx -y pnpm@12.29.0 format:check
npx -y pnpm@12.29.0 lint
npx -y pnpm@12.29.0 typecheck
npx -y pnpm@12.29.0 test           # needs db:up
npx -y pnpm@12.29.0 build
npx -y pnpm@12.29.0 worker:build
npx -y pnpm@12.29.0 test:worker    # 20 posts, a killed worker and an emptied Redis. About 3 minutes
npx -y pnpm@12.29.0 test:browser   # the whole app in a browser. Needs build first
```

## Before the first push

Turn on the guard that stops a push to `main` (once on each computer):

```powershell
git config core.hooksPath .githooks
```

A database change goes in two merges: first add, later remove (Branch Rules, section 7). Make one with
`npx -y pnpm@12.29.0 db:generate --name=what-changed` after changing `src/db/schema.ts`.
