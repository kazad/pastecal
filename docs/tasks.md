# pastecal: master task list

The single source of truth for what's done, in progress and next. Updated by the coordinator
(Claude) after every merge or decision. Agents read it before starting and never edit someone
else's row. Details and ground rules: `docs/pro-plan.md`. Launch commands: `docs/pro-launch.md`.

Status: `done` · `in progress (<owner>)` · `next` · `later` · `blocked (<on what>)` · `decided`
Branch column: where the work lives until it merges into `pro` (the Pro integration branch).

Last updated: 2026-10-23 (night). Preview live at https://preview.pastecal.com (Stripe test mode). Box copy: omarchy ~/Projects/pastecal-box (HANDOFF.md).

## Now: launch track (feature freeze: only these until Pro is live)

| ID | Task | Owner | Branch | Status |
|---|---|---|---|---|
| L1 | Merge free-harden into pro, resolve conflicts, run every suite + CF-path browser pass + CSP check | Claude (integrator agent) | pro | done |
| L2 | `scripts/test-all.sh`: one command that boots every server each suite needs and prints a pass/fail table | Claude (agent) | test-all | done |
| L3 | Pricing consistency: branding removal moves to Teams; Pro shows a small "Made with pastecal" footer (merge with the "Hosted on pastecal · Report" footer); Teams $10/mo or $100/yr everywhere (pricing page, waitlist, FAQ, terms); privacy page covers visit counting, welcome email, self-serve delete; reserved names for /report, /signin, /pro, /pricing, /explore | Claude | — | done |
| L4 | Final verification red team on the merged branch: regression test for every finding from both reviews + fresh review of the fix diffs | Claude | — | next (after L1, L3) |
| L5 | Deploy the live-site security hotfix (free-harden) on its own, after a CF-path browser pass | Kalid (deploy) + Claude (checks) | free-harden | blocked (L1 browser pass) |
| L6 | Restricted Stripe key: rerun the sandbox e2e with an rk_test key that has exactly the runbook's permissions (incl. Subscriptions write, Refunds write), or launch with a full secret key | Claude + Kalid (key) | — | next |
| L7 | Sandbox check of refund → unlock and dispute → unlock with real Stripe test mode | Claude | — | next |
| L8 | Confirm the test email from login@pastecal.com shows SPF/DKIM/DMARC PASS | Kalid | — | blocked (Kalid) |
| L9 | Stripe live: activate payments, public business name "pastecal", portal settings, live webhook, live key with the right permissions | Kalid | — | blocked (Kalid) |
| L10 | Secrets + deploy pro + smoke test + one real $2.99 purchase, cancel, refund | Kalid + Claude | pro | blocked (L1–L9) |
| L11 | Soft launch: email the waitlist; watch health check, sign-in funnel, errors daily for a week | Kalid + Claude | — | later |

## In flight (own branches, merge after L1 through the queue)

| ID | Task | Owner | Branch | Status |
|---|---|---|---|---|
| F1 | preview.pastecal.com staging: separate Worker, Stripe test mode, test-card banner, noindex | Claude (agent) | pro-staging | done; deployed (9aaf1a7), waiting on Kalid's sign-in + 4242 walkthrough |
| F2 | Rolling sessions (sign-in lasts a year, renewed on use) + test inbox (test@, test-signin@, test-welcome@, test-weekly@pastecal.com → Worker; tokens redacted) | Claude (agent) | pro-inbox | done, waiting in merge queue (after L1); routing rules are Kalid's commands after deploy |
| F3 | Marketing video (HyperFrames, real screen recordings, 16:9 + square) | Claude (agent) | ~/pastecal-video | in progress |
| F4 | Secret events (Gemini): must remove `?key=` / keyed feed URLs before review | Gemini | gemini | blocked (Gemini fixes) |

## Done (merged into pro, tested)

- Server-side lock; editor keys hashed; every write path enforced (lock.test 11)
- Magic-link sign-in with Continue confirmation, CSRF checks, rate limits, sign out everywhere, delete account (accounts.test 16)
- Stripe billing: yearly/monthly checkout, signed webhook, portal, one buyer at a time, conflict refunds, refunds/disputes unlock, test-key guard (billing.test 22)
- Real Stripe sandbox end to end (6) and browser walkthrough as owner/visitor/editor (8)
- Pro screens: lock badge, Make your own copy, editor link, Pro panel, /pro/done, branding hidden (to change in L3)
- Account section in the logo menu
- Named editor links + owner-only Pro settings (server) (permissions.test 15)
- Stats (server + page) and history/restore (server + screens), free 7-day history (stats 11, restore 14)
- Red-team fixes: restore collisions, owner-scoped history, stats inflation, key-guess limit, report link
- Welcome email, "lock this calendar" nudge, daily health check (welcome 6, pro-health 5)
- Polish: blue editor/popups, sample event, color names, header, toolbar, Figtree, calendar styling
- Paid-plan wording in terms, privacy, pricing FAQ; pricing page header
- Runbook (`docs/pro-launch.md`) and smoke test (`scripts/pro-smoke.sh`)
- Email Sending on for pastecal.com (DNS verified); live Stripe product + prices created; Stripe sandbox product + prices
- Delete account button in the account menu; pricing no longer marks history, restore and stats as Soon
- Demo calendars: /view/demo and /view/ni191jkhnx

## Next after launch (ranked by return, low risk first)

| ID | Task | Return | Risk | Size | Status |
|---|---|---|---|---|---|
| N1 | Named editor links screens (list, label, revoke one) | High | Low | S | next |
| N2 | Free basic stats ("42 views this week · 3 calendar apps following") + `/<name>/stats` and `/<name>/history` deep links | High | Low | S | next |
| N3 | Weekly report email for Pro owners (summary + next week's events; only when something happened; one-click unsubscribe) | High | Low–med | M | next |
| N4 | Subcalendars / layers (toggle categories; `?layers=` on embeds and ICS) | Med–high | Low | M | later |
| N5 | Sign-up and RSVP slots (see the Explore and Sign-ups spec) | High | Medium | L | later |
| N6 | Moderation: report button, review queue, take-down process | Needed for N5/N8 | Low | M | later |
| N7 | Teams: up to 10 calendars, branding removal, logo and theme, shared admins | High later | Medium | L | later |
| N8 | Explore directory, invite-only first | Uncertain | High | L | later |
| N9 | Secret events (after Gemini's fixes + review) | Medium | High | M | later |
| N10 | Suggested events | Medium | Medium | L | later |
| N11 | Retire Firebase (remove client paths, copy-back, functions, old hosting) | Cost, safety | Medium | M | later |

## Decided

- Pro $24/year or $2.99/month per calendar; no trial; launch price kept for existing subscribers if prices rise
- Teams $10/month or $100/year (opens later); branding removal is a Teams feature
- Sign-in: magic link only (no passwords, no Google for now); only the owner has an account
- Helpers use editor links; no shared passwords
- Disputes ("someone locked our calendar"): support@pastecal.com; anyone locked out can make their own copy
- Free sees 7 days of history and a basic view count; Pro gets full history, restore and advanced stats
- Labels on the pricing page: no label = available now; "Soon" for everything else; no "Beta"
- Soft launch to the waitlist first, then everyone
