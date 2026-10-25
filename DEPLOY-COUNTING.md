# Deploy: per-calendar stats counting (branch `prod-counting`)

This turns on stats **counting** in production so history starts accumulating before Pro launches.
Nothing is shown to anyone. No stats endpoint, no Pro UI, no lock, billing or trial code, no client changes.

## What's in it (vs `master` 94ad206, "Production as deployed")

- `cloudflare/src/RoomInsight.js` (new): the counting half of the Pro branch's file, copied verbatim.
  It includes `countHit`, the daily salt and hash set, the caps, and the `stats_daily`, `stats_seen`
  and `stats_salt` tables with their migrations (`views`, `apps_json`, `hours_json`, `sources_json`).
  The tables are identical to Pro's, so Pro's report reads this history unchanged. Restore and
  `statsReport` are not included.
- `cloudflare/src/Insight.js` (new): `isBot`, `hitHeaders` and `withoutSourceParams`, plus the
  `stats-dump` test hook. The hook needs both `ACCOUNTS_DEV_MODE=1` **and** the `IMPORT_SECRET`
  bearer, exactly as on Pro. Production never sets `ACCOUNTS_DEV_MODE`, so there it always answers 403.
- `cloudflare/src/CalendarRoom.js` (+15 lines):
  - The constructor creates the stats tables. They are additive only (`CREATE TABLE IF NOT EXISTS`,
    `ADD COLUMN` in try/catch). The whole step is wrapped in try/catch: if it ever failed, the
    calendar would still open and simply not be counted.
  - `fetch` calls `countHit` without awaiting it, with a `.catch` that logs `[stats] count failed`.
    Counting cannot fail or delay a read or a write.
  - `stats-dump` answers only `http://internal/...` requests.
- `cloudflare/src/index.js` (+30 lines):
  - What gets marked:
    - `GET /cal/<id>`, `/cal/<id>/ws`, `/cal/view/<id>` and `/cal/view/<id>/ws` are marked as views.
    - `/<id>.ics` and `/view/<id>.ics` are marked as follows.
    - Bots, crawlers and curl are never marked.
  - Every public request forwarded to a room goes through `forRoom`. It strips any `X-PC-*` header
    the client sent, so nobody can forge a hit, and it drops `Referer`.
  - Old clients send no `?src`, so the source falls back to Referer and Sec-Fetch-Dest. A URL
    without `embed`, `ref` or `src` is forwarded exactly as it came.
- `wrangler.jsonc` is unchanged from master: CALENDARS, DIRECTORY, CREATE_LIMITER, BACKUPS
  (pastecal-backups), EVENTS (pastecal_events), the hourly cron, FIREBASE_DB_URL and COPY_BACK.
  Counting adds no binding and no Durable Object migration tag (same SQLite class).
- Master's production features (R2 backups and `/api/backup/*`, the `/api/collect` collector, and
  the hourly cron `scheduled` handler) are kept unchanged alongside the counting.
- Tests:
  - `test/unit/room-insight-breakdowns.test.js` (ported from Pro).
  - `test/unit/room-insight-counting.test.js`: caps, roll-over, privacy, migration over master's
    schema, the Worker half, and a check that Pro's report reads these rows.
  - `cloudflare/test/stats.test.mjs` (ported from Pro; reads rows through the dev dump).
  - `cloudflare/test/master-compat.test.mjs`: seeds rooms with master's code, then checks that the
    new code reads them byte-identically.

## BLOCKER found 2026-10-25: the live Worker is not master 94ad206

A read-only `wrangler versions view` of the live version (1c8475eb, a secret change on top of
code uploaded 2026-10-23 21:45 UTC) shows it differs from master:
- Bindings: `WAITLIST` (a `Waitlist` Durable Object class).
- Migration tag: `v3`.
- Handlers: `fetch` only. There is no `scheduled` handler, so the hourly backup cron isn't live.
- An assets `_headers` file with `/pricing`, `/privacy` and `/terms` rules.

master (and so this branch) has no Waitlist class and only migration tags v1 and v2. Deploying it
as-is would either be refused by Cloudflare (a class that existing Durable Objects depend on is
no longer exported) or drop the waitlist. It would also replace the live `public/` pages with
master's.

These local branches have Waitlist with v3 (not v4), BACKUPS, EVENTS and no `scheduled` handler:
`homepage-tour` (last commit 21:30 UTC Oct 23, 15 minutes before the live upload; the closest
match), `polish`, `pro-lock`, `history-zero` and `free-harden`. None is merged into master.

Before deploying, put the live code on master (commit it, or merge the branch it came from), then
rebase `prod-counting` onto that.

## Before deploying (read-only)

`pastecal-sync` is deployed by hand from `master`. Since 94ad206, master holds what was live,
uncommitted until then. Confirm the live version still matches it:

```sh
cd ~/worktrees/pc-prod-counting/cloudflare
npx wrangler deployments list --name pastecal-sync   # the live version id, and when it was deployed
npx wrangler versions view <live-version-id> --name pastecal-sync   # bindings: BACKUPS, EVENTS, CALENDARS, DIRECTORY, CREATE_LIMITER
npx wrangler secret list --name pastecal-sync         # names only; ACCOUNTS_DEV_MODE must NOT be there
```

If something was deployed after 94ad206 that isn't on master, stop. Commit it to master first,
then rebase this branch onto it.

## Deploy (owner)

Deploy from this worktree (branch `prod-counting`), not from the main checkout:

```sh
cd ~/worktrees/pc-prod-counting/cloudflare
npx wrangler deploy --dry-run --outdir .dry-run   # bindings must equal master's: CALENDARS, DIRECTORY, CREATE_LIMITER, BACKUPS, EVENTS, ASSETS, FIREBASE_DB_URL, COPY_BACK; cron 0 * * * *
npx wrangler deploy                                # Worker: pastecal-sync
```

## After deploying: keep master the production source

Fast-forward `master` to `prod-counting` (it is master plus one commit). Otherwise the next routine
deploy from master quietly stops counting. That is a gap in the history, not an outage.

When `pro` merges into master, these files conflict:
- `RoomInsight.js`, `Insight.js`, `cloudflare/test/stats.test.mjs` and
  `test/unit/room-insight-breakdowns.test.js`
- the `CalendarRoom.js` and `index.js` hunks

Take pro's side for all of them. The table schema is identical, so no data migration is needed.
Keep `test/unit/room-insight-counting.test.js` and `cloudflare/test/master-compat.test.mjs` if
they still pass.

## Verify after deploy (read-only)

curl's user agent counts as a bot, so none of these checks are counted.

```sh
# 1. The new code is live. Run this once BEFORE deploying (it must not be 403) and again after:
#    this branch answers 403 "forbidden" (always, in production: no ACCOUNTS_DEV_MODE).
curl -s -o /dev/null -w '%{http_code}\n' https://pastecal.com/api/admin/cal/x/stats-dump      # after: expect 403

# 2. Calendars still read as before. Use a calendar you own: expect 200 and the same JSON, and the
#    feed's ETag the same as before the deploy.
curl -s -o /dev/null -w '%{http_code}\n' "https://pastecal.com/cal/<your-calendar>"
curl -sI "https://pastecal.com/<your-calendar>.ics" | grep -i -E '^(HTTP|etag)'

# 3. No counting errors. Open pastecal.com in a browser meanwhile; nothing should match.
npx wrangler tail pastecal-sync --search "[stats]"
```

Nothing in production reads the counts yet, by design. The first read is Pro's room `stats` route
(`/api/stats`, `/api/pro/stats`) when Pro ships.

Note: preview.pastecal.com's Worker uses pastecal-sync's own calendar rooms.
- Preview traffic will be counted too. It is real calendars, with the same bot and privacy rules.
- Preview's `/api/stats` keeps answering `503 stats-unavailable`, because this branch does not add
  the room's `stats` read route.

## Roll back

```sh
cd ~/worktrees/pc-prod-counting/cloudflare
npx wrangler rollback --name pastecal-sync     # back to the previous version
```

Or redeploy master: `git -C ~/worktrees/pc-prod-counting switch --detach master`, then
`cd cloudflare && npx wrangler deploy`, then `git switch prod-counting` to come back.

The stats tables stay in each room. master never reads them, so they are inert. Redeploying this
branch later picks up where it stopped.
