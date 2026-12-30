# The PostOne server

How to put PostOne on one small server and look after it. Do the steps in order. Commands that start with
`ssh` run on your own computer. All others run on the server, in `/opt/postone`.

**What you need:** the domain, a server (Ubuntu 26.04, 2 CPU, 4 GB memory, for example in Singapore), Cloudflare
with R2, Resend, a TikTok developer account, a Telegram bot, and a password manager for every key.

| Container  | Job                                                             | Open to the internet  |
| ---------- | --------------------------------------------------------------- | --------------------- |
| `caddy`    | HTTPS                                                           | Yes, ports 80 and 443 |
| `web`      | Screens and API                                                 | Only through `caddy`  |
| `worker`   | Sends the posts                                                 | No                    |
| `migrate`  | Changes the database, then stops. Runs before every new version | No                    |
| `postgres` | Data and the schedule                                           | No                    |
| `redis`    | The queue                                                       | No                    |
| `backup`   | An encrypted copy every night                                   | No                    |

---

## 1. Prepare the server

1. Create the server with your SSH key. Log in as `root` and install [Docker](https://docs.docker.com/engine/install/ubuntu/).
2. Make a user for the deploys and turn on the firewall:

   ```bash
   adduser --disabled-password --gecos "" deploy
   usermod -aG docker deploy
   install -d -o deploy -g deploy -m 750 /opt/postone
   install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
   ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443 && ufw enable
   ```

   A user in the `docker` group can do everything on the server. Protect its key like the root password.

3. In `/etc/ssh/sshd_config`, set `PasswordAuthentication no`, then run `systemctl restart ssh`. Keep this window
   open and test the log in from a second one.
4. In Cloudflare DNS, add an `A` record for the domain with the server's IP. Choose **DNS only** (grey cloud), so
   Caddy can get its certificate. The request limits need it too: with the orange cloud, every visitor would seem to
   have an address of Cloudflare.

## 2. Cloudflare R2

Make **two private buckets** and **two keys**. Each key may read and write only its own bucket.

| Bucket            | For               | The key goes into |
| ----------------- | ----------------- | ----------------- |
| `postone-media`   | Photos and videos | `.env`            |
| `postone-backups` | Database copies   | `backup.env`      |

On `postone-media`, set two things:

- **CORS**, so that a phone may upload straight to R2:

  ```json
  [
    {
      "AllowedOrigins": ["https://YOUR-DOMAIN"],
      "AllowedMethods": ["PUT"],
      "AllowedHeaders": ["*"],
      "MaxAgeSeconds": 3600
    }
  ]
  ```

- **Lifecycle:** "abort incomplete multipart uploads after 7 days". **Never add a rule that deletes files by age:** it
  would delete the video of a post that is scheduled for next month. PostOne removes files itself.

## 3. Settings

Copy the two example files to the server, then fill them in there:

```bash
scp deploy/.env.example deploy@SERVER:/opt/postone/.env
scp deploy/backup/backup.env.example deploy@SERVER:/opt/postone/backup.env
ssh deploy@SERVER
cd /opt/postone && chmod 600 .env backup.env
nano .env
```

- `POSTGRES_PASSWORD`, `ADMIN_DB_PASSWORD` and `AUTH_SECRET`: three different values from `openssl rand -hex 32`.
- `POSTONE_IMAGE`: `ghcr.io/` + your GitHub name + `/postone`, in small letters.
- Leave `POSTONE_TAG=none`. The first deploy changes it.
- `TURNSTILE_…`: in Cloudflare, **Turnstile → Add widget**, hostname = your domain, mode **Managed**. Copy both keys.
  If Cloudflare ever has a problem and nobody can log in, empty both lines and run `docker compose up -d`.
- `OPERATOR_…`: who runs PostOne. The Privacy Policy and Terms show it, so every line must be true.

**The backup key.** On **your own computer**, install [age](https://github.com/FiloSottile/age) and run
`age-keygen -o age-key.txt`. Put the public key (`age1…`) into `backup.env`. Save the whole file in your password
manager. **Without it, no backup can be opened. It must never be on the server.**

## 4. Turn on automatic deploys

1. On your computer, make a key only for deploys: `ssh-keygen -t ed25519 -f postone-deploy -N ""`. Add the text of
   `postone-deploy.pub` to `/home/deploy/.ssh/authorized_keys` on the server.
2. Get the server's own key: `ssh-keyscan -t ed25519 SERVER`. Compare it with
   `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server (use `ssh-keygen -lf -` for the first one).
3. On GitHub: **Settings → Secrets and variables → Actions**.

   | Kind     | Name                 | Value                        |
   | -------- | -------------------- | ---------------------------- |
   | Secret   | `DEPLOY_HOST`        | The server's IP or name      |
   | Secret   | `DEPLOY_USER`        | `deploy`                     |
   | Secret   | `DEPLOY_SSH_KEY`     | The text of `postone-deploy` |
   | Secret   | `DEPLOY_KNOWN_HOSTS` | The line from `ssh-keyscan`  |
   | Variable | `DEPLOY_ENABLED`     | `true`                       |

   `DEPLOY_HOST` must be written exactly as in the `ssh-keyscan` line.

4. Merge something into `main`. **Checks** runs first, then **Deploy**. When both are green, open
   `https://YOUR-DOMAIN`.

From now on, every merge does this by itself: build → database changes → restart. If a database change fails, the old
version keeps running.

## 5. The first log in

```bash
docker compose exec web node --conditions=react-server dist/invite.mjs you@example.com --admin
```

It prints a link that works once. Open it, choose a password, and set up the code from a phone app when the admin page
asks. Save the backup codes in your password manager. After that, make invitations on the admin page.

## 6. TikTok

In PostOne's app at developers.tiktok.com, add **Login Kit** and **Content Posting API** (with Direct Post).

1. Login Kit, platform **Web**, redirect address, exactly like this:

   ```
   https://YOUR-DOMAIN/api/connect/tiktok
   ```

2. Terms: `https://YOUR-DOMAIN/terms`. Privacy Policy: `https://YOUR-DOMAIN/privacy`.
3. Copy the client key and secret into `.env`, then `docker compose up -d`.
4. Ask for the app review, and after it for the Direct Post audit. Until the audit is passed, posts are "Only me", the
   creators' accounts must be private, and at most 5 people can post in 24 hours.
5. After the audit: `TIKTOK_APP_APPROVED=yes`, then `docker compose up -d`.

YouTube and Facebook work the same way, with their own redirect addresses. A platform without keys isn't shown as
connectable.

```
https://YOUR-DOMAIN/api/connect/youtube
https://YOUR-DOMAIN/api/connect/facebook
```

A new `AUTH_SECRET` makes the saved permissions unreadable: every creator must then connect again.

## 7. Monitors outside the server

A server that is off can't send a message, so use a free outside monitor. It needs two checks:

- **Website and worker:** open `https://YOUR-DOMAIN/api/health` every 5 minutes. Anything except `200` is an alarm.
- **Backup:** a "heartbeat" check that expects one call a day. Put its address into `BACKUP_PING_URL`.

---

## Every day

| I want to…                           | Command                                       |
| ------------------------------------ | --------------------------------------------- |
| See what is running                  | `docker compose ps`                           |
| Read the logs                        | `docker compose logs --tail 100 worker`       |
| Restart everything                   | `docker compose restart`                      |
| Start after the server was off       | Nothing. It starts by itself                  |
| Make a backup now                    | `docker compose exec backup backup.sh`        |
| See all backups                      | `docker compose exec backup restore.sh list`  |
| Remove old app versions (free space) | `docker image prune -a --filter "until=720h"` |

## Wrong or double posts: stop the worker first

```bash
docker compose stop --timeout 10 worker
```

Nothing is sent any more. Without `--timeout 10` it can take 26 minutes, because the worker first finishes a big upload. The website still works, and scheduled posts stay in the database. Then look for the reason.
Start again with `docker compose start worker`. Posts that are more than 1 hour late are not sent by themselves: each
creator is asked.

## The new version is broken

```bash
bash deploy.sh previous
```

If a deploy is red because the new version did not start, its last line shows the command that brings the old one back.

This brings back the old **code**, not the old **data**. That is why a database change is made in two merges. Then press
**Revert** on the merged pull request on GitHub, or the next deploy brings the problem back.

## Restore a backup

**Test this once before the beta** (task B14), and then a few times a year. The test changes nothing in the live
database.

1. On **your own computer**, where `age-key.txt` is. The key goes through the connection and is not saved on the server:

   ```bash
   ssh deploy@SERVER 'cd /opt/postone && docker compose run --rm -T backup restore.sh latest postone_check' < age-key.txt
   ```

   In PowerShell: `Get-Content age-key.txt | ssh deploy@SERVER 'cd /opt/postone && …'`

2. It shows the number of creators and posts and the time of the newest post. Compare them with the live app.
3. Remove the test: `docker compose exec postgres dropdb -U postone postone_check`

**A real restore,** when the live database is lost or damaged. Everything after the backup is gone:

```bash
docker compose stop web worker
# Step 1 above, with the name postone_restored
docker compose exec postgres psql -U postone -d postgres -v ON_ERROR_STOP=1 -1 \
  -c 'alter database postone rename to postone_broken' -c 'alter database postone_restored rename to postone'
docker compose exec redis redis-cli flushall
docker compose up -d
```

`flushall` empties only the queue. The schedule is in the database, and the worker fills the queue again within a minute.
Then:

- Look at the posts from the time after the backup. PostOne doesn't know that they were sent. It asks each creator about
  posts that are more than 1 hour late, but tell them yourself too.
- If somebody deleted their account after the backup, it is back. Delete it again.
- Keep `postone_broken` until you are sure. Then: `docker compose exec postgres dropdb -U postone postone_broken`

**A new server:** do steps 1 to 4 again with the same `.env` and `backup.env`, then a real restore.

## A key was stolen or committed

Change it **at the provider first**, then in `.env`, then `docker compose up -d`.

| Key                  | What happens when you change it                                                              |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `AUTH_SECRET`        | Everybody must log in again. The admin phone code stops working: see below                   |
| `ADMIN_DB_PASSWORD`  | Nothing. The `migrate` step sets it                                                          |
| `POSTGRES_PASSWORD`  | First: `docker compose exec postgres psql -U postone -c "alter role postone password 'NEW'"` |
| The backup key (age) | New backups use the new key. Keep the old key for 30 days, for the old backups               |

After a new `AUTH_SECRET`, turn off the admin's old phone code, log in, and set up a new one:

```bash
docker compose exec postgres psql -U postone \
  -c 'delete from two_factor' -c 'update "user" set two_factor_enabled = false'
```

The same helps if the phone and the backup codes are lost.

## Updates

Once a month: `sudo apt update && sudo apt upgrade`, then restart the server at a quiet time. Versions of PostgreSQL,
Redis and Caddy are changed in `compose.yml` through a pull request, like code. **PostgreSQL 19 is not a normal update:**
it needs a backup and a restore.
