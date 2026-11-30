// Pro Unlimited end to end against a REAL Stripe sandbox (test mode): Checkout URL, a paid Unlimited
// subscription, the webhook locks the calendar it was bought from, a second calendar locks with one
// call (no checkout), cancel, both fall back read-only.
// Needs: wrangler dev on BASE with --env-file .dev.vars.stripe (sandbox sk_test key, all four price ids,
// the `stripe listen` signing secret) plus --var ACCOUNTS_DEV_MODE:1 --var IMPORT_SECRET:dev-secret
// --var FIREBASE_DB_URL: --var COPY_BACK:, and `stripe listen --forward-to <BASE>/api/stripe/webhook`
// (events as in stripe-sandbox-e2e.mjs). The stripe CLI acts on the same sandbox: export STRIPE_API_KEY.
// Run: PRICE_UNLIMITED_YEARLY=<price id> BASE=http://localhost:8880 node test/unlimited-sandbox-e2e.mjs   (never production)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const BASE = process.env.BASE || 'http://localhost:8880', SECRET = process.env.IMPORT_SECRET || 'dev-secret';
const PRICE = process.env.PRICE_UNLIMITED_YEARLY;
assert.ok(PRICE && /^price_/.test(PRICE), 'PRICE_UNLIMITED_YEARLY');
assert.ok(/^sk_test_/.test(process.env.STRIPE_API_KEY || ''), 'the stripe CLI must use a TEST key');
const ORIGIN = { Origin: BASE, 'Content-Type': 'application/json' };
let n = 0; const step = (s) => console.log(`  ok ${++n} - ${s}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const admin = (p) => fetch(BASE + p, { headers: { Authorization: `Bearer ${SECRET}` } }).then((r) => r.json());
async function until(fn, ms = 60000, every = 1500) {
    const t0 = Date.now();
    for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(every); }
}
const stripeJson = (args) => JSON.parse(execFileSync('stripe', args, { encoding: 'utf8' }).replace(/^[^{]*/, ''));

const run = Date.now().toString(36), c1 = `e2e-unl1-${run}`, c2 = `e2e-unl2-${run}`, email = `e2e-unl-${run}@example.com`;
for (const c of [c1, c2]) {
    const r = await fetch(`${BASE}/cal/${c}`, { method: 'POST', body: JSON.stringify({ title: `E2E ${c}`, events: [] }) });
    assert.equal(r.status, 201, await r.text());
}
await fetch(BASE + '/api/auth/start', { method: 'POST', headers: ORIGIN, body: JSON.stringify({ email }) });
const token = (await admin(`/api/admin/accounts/outbox?email=${encodeURIComponent(email)}`)).emails.at(-1).text.match(/#t=([A-Za-z0-9_-]+)/)[1];
let r = await fetch(BASE + '/api/auth/verify', { method: 'POST', headers: ORIGIN, body: JSON.stringify({ token }) });
const cookie = r.headers.get('set-cookie').split(';')[0], authed = { ...ORIGIN, Cookie: cookie };
const owner = (await admin(`/api/admin/accounts/lookup?email=${encodeURIComponent(email)}`)).user.id;
const status = async (c) => (await fetch(`${BASE}/api/pro/status?calendar=${c}`, { headers: { Cookie: cookie } })).json();
step('two calendars; owner signed in through the emailed link');

r = await fetch(BASE + '/api/pro/checkout', { method: 'POST', headers: authed, body: JSON.stringify({ plan: 'unlimited', interval: 'year', calendarId: c1 }) });
const out = await r.json();
assert.equal(r.status, 200, JSON.stringify(out)); assert.match(out.url, /^https:\/\/checkout\.stripe\.com\//);
step('Unlimited checkout returns a real Stripe Checkout URL');

// Pay the way Checkout would: a customer with the test card, subscribed to the Unlimited price, with checkout's metadata.
const customer = stripeJson(['customers', 'create', '--email', email, '-d', 'payment_method=pm_card_visa', '-d', 'invoice_settings[default_payment_method]=pm_card_visa']);
const sub = stripeJson(['subscriptions', 'create', '--customer', customer.id, '-d', `items[0][price]=${PRICE}`,
    '-d', 'metadata[plan]=unlimited', '-d', `metadata[user_id]=${owner}`, '-d', `metadata[lock_calendar]=${c1}`]);
assert.equal(sub.status, 'active'); assert.equal(sub.livemode, false);
step('paid with pm_card_visa: a real sandbox Unlimited subscription ($79/year) is active');

let st = await until(async () => { const s = await status(c1); return s.locked ? s : null; });
assert.ok(st, 'c1 never locked');
assert.deepEqual([st.isOwner, st.plan, st.unlimited], [true, 'unlimited', true]);
step('webhook (stripe listen) locked the calendar it was bought from, under Unlimited');

r = await fetch(BASE + '/api/pro/lock', { method: 'POST', headers: authed, body: JSON.stringify({ calendarId: c2 }) });
assert.equal(r.status, 200, await r.clone().text());
st = await status(c2);
assert.deepEqual([st.locked, st.isOwner, st.plan], [true, true, 'unlimited']);
const me = await (await fetch(BASE + '/api/me', { headers: { Cookie: cookie } })).json();
assert.equal(me.plan, 'unlimited'); assert.equal(me.unlimited.interval, 'year');
assert.deepEqual(me.calendars.map((c) => c.id).sort(), [c1, c2].sort());
step('second calendar locked with POST /api/pro/lock, no checkout; /api/me lists plan unlimited and both calendars');

stripeJson(['subscriptions', 'cancel', sub.id]);
const fell = await until(async () => { const a = await status(c1), b = await status(c2); return !a.locked && !b.locked ? [a, b] : null; });
assert.ok(fell, 'calendars still locked after cancel');
for (const s of fell) assert.deepEqual([s.locked, s.paused, s.lapsedOwner], [false, true, true]);
const me2 = await (await fetch(BASE + '/api/me', { headers: { Cookie: cookie } })).json();
assert.equal(me2.plan, null); assert.equal(me2.unlimited.status, 'canceled');
step('canceled in Stripe: the webhook paused both calendars (read-only for everyone, the owner sees Pro ended)');

console.log(`\n${n} checks passed (sandbox ${sub.id})`);
