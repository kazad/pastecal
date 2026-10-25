// Branded calendars (spike): an owner's logo is uploaded to pastecal and served from pastecal's origin,
// never loaded from the owner's server. Against `wrangler dev` with dev sign-in and the real lock:
//   node node_modules/.bin/wrangler dev --port 8996 --persist-to /tmp/pc-brand-test --var COPY_BACK: \
//     --var FIREBASE_DB_URL:http://127.0.0.1:9 --var ACCOUNTS_DEV_MODE:1 --var IMPORT_SECRET:dev-secret --var LOCK_API_BASE:
//   BASE=http://localhost:8996 node test/brand-logo.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:8996', SECRET = process.env.IMPORT_SECRET || 'dev-secret';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const run = Date.now().toString(36);
const enc = encodeURIComponent;
const auth = { Authorization: `Bearer ${SECRET}` };
let n = 0; const step = (s) => console.log(`  ok ${++n} - ${s}`);
let ip = 0; const nextIp = () => `10.31.${Math.floor(++ip / 200)}.${ip % 200}`;
const post = (p, body, { cookie, origin = BASE } = {}) => fetch(BASE + p, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}), 'CF-Connecting-IP': nextIp() } });
async function signIn(email) {
    assert.equal((await post('/api/auth/start', { email })).status, 200);
    const mails = (await (await fetch(`${BASE}/api/admin/accounts/outbox?email=${enc(email)}`, { headers: auth })).json()).emails;
    const token = mails.at(-1).text.match(/\/signin#t=([A-Za-z0-9_-]+)/)[1];
    const r = await post('/api/auth/verify', { token });
    const userId = (await (await fetch(`${BASE}/api/admin/accounts/lookup?email=${enc(email)}`, { headers: auth })).json()).user.id;
    return { cookie: r.headers.get('set-cookie').split(';')[0], userId };
}

const id = `brand-logo-${run}`;
assert.equal((await fetch(`${BASE}/cal/${id}`, { method: 'POST', headers: { 'CF-Connecting-IP': nextIp() }, body: JSON.stringify({ title: 'Brand', options: {}, events: [] }) })).status, 201);
const owner = await signIn(`brand-owner-${run}@example.com`);
const other = await signIn(`brand-other-${run}@example.com`);
const png = fs.readFileSync(path.join(HERE, '../../test/fixtures/brand-logos/yoga.png')).toString('base64');

// Not locked yet: no Pro, no logo.
let r = await post('/api/pro/logo', { calendarId: id, image: png }, { cookie: owner.cookie });
assert.equal(r.status, 409);
const lock = await fetch(`${BASE}/api/admin/cal/${enc(id)}/lock`, { method: 'POST', headers: auth, body: JSON.stringify({ ownerId: owner.userId }) });
assert.equal(lock.status, 200);
step('a calendar that is not locked (not Pro) refuses a logo with 409 not-locked');

r = await post('/api/pro/logo', { calendarId: id, image: png });
assert.equal(r.status, 401);
r = await post('/api/pro/logo', { calendarId: id, image: png }, { cookie: other.cookie });
assert.equal(r.status, 403);
r = await post('/api/pro/logo', { calendarId: id, image: png }, { cookie: owner.cookie, origin: 'https://evil.example' });
assert.equal(r.status, 403);
step('only the signed-in owner can upload, from this site: 401 signed out, 403 another user, 403 cross-origin');

const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
r = await post('/api/pro/logo', { calendarId: id, image: svg }, { cookie: owner.cookie });
assert.equal(r.status, 415);
const html = Buffer.from('<!doctype html><script>alert(1)</script>' + 'x'.repeat(40)).toString('base64');
assert.equal((await post('/api/pro/logo', { calendarId: id, image: html }, { cookie: owner.cookie })).status, 415);
const gif = Buffer.from('GIF89a' + 'x'.repeat(40)).toString('base64');
assert.equal((await post('/api/pro/logo', { calendarId: id, image: gif }, { cookie: owner.cookie })).status, 415);
const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300 * 1024)]).toString('base64');
assert.equal((await post('/api/pro/logo', { calendarId: id, image: big }, { cookie: owner.cookie })).status, 413);
assert.equal((await post('/api/pro/logo', { calendarId: id, image: 'not base64!!' }, { cookie: owner.cookie })).status, 400);
step('SVG, HTML and GIF bytes are refused (415, sniffed, whatever the name), over 256 KB is 413, junk is 400');

r = await post('/api/pro/logo', { calendarId: id, image: 'data:image/png;base64,' + png }, { cookie: owner.cookie });
assert.equal(r.status, 200);
const out = await r.json();
assert.match(out.logoUrl, /^\/api\/brand-logo\/[0-9a-f]{64}$/);
assert.equal(out.settings.branding.logoUrl, out.logoUrl);
assert.ok(!out.logoUrl.includes(id), 'the logo URL says nothing about the calendar');
const cal = await (await fetch(`${BASE}/cal/${enc(id)}`)).json();
assert.equal(cal.proSettings.branding.logoUrl, out.logoUrl);
step('a PNG is stored content-addressed; branding.logoUrl is set in proSettings (and so sent to every tab)');

const img = await fetch(BASE + out.logoUrl);
assert.equal(img.status, 200);
assert.equal(img.headers.get('content-type'), 'image/png');
assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
assert.match(img.headers.get('content-security-policy'), /default-src 'none'/);
assert.match(img.headers.get('cache-control'), /immutable/);
assert.deepEqual(Buffer.from(await img.arrayBuffer()), Buffer.from(png, 'base64'));
assert.equal((await fetch(`${BASE}/api/brand-logo/${'0'.repeat(64)}`)).status, 404);
step('GET /api/brand-logo/<sha256>: the same bytes, image/png, nosniff, default-src none, immutable; unknown hashes 404');

r = await post('/api/pro/settings', { calendarId: id, settings: { branding: { logoUrl: 'https://tracker.example/pixel.png' } } }, { cookie: owner.cookie });
assert.equal(r.status, 400);
r = await post('/api/pro/settings', { calendarId: id, settings: { branding: { logoUrl: null } } }, { cookie: owner.cookie });
assert.equal((await r.json()).settings.branding.logoUrl, null);
step('an outside logo URL is refused by /api/pro/settings; logoUrl:null removes the logo');
console.log(`\n${n} checks passed`);
