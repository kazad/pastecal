// Branded calendars spike: seed three sample business brands on a LOCAL demo server and print their links.
// Run the Pro demo first (it is local only: Firebase off, Stripe faked, ACCOUNTS_DEV_MODE on):
//   DEMO_PORT=8994 DEMO_STATE=$HOME/.pastecal-demo-state-brand node scripts/demo-pro.mjs
//   BASE=http://localhost:8994 node scripts/brand-demo.mjs [mode]     mode: light | dark | auto (default light)
// Each brand: a calendar with a week of events and a view link, its own owner (signed in through the dev
// outbox), locked with a Pro trial, its logo uploaded (POST /api/pro/logo), and its look saved.
// Writes the owners' session cookies to <DEMO_STATE>/brands.json for screenshots. Never preview or production.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE || 'http://localhost:8994';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) { console.error('BASE must be a local server'); process.exit(1); }
const STATE = process.env.DEMO_STATE || path.join(os.homedir(), '.pastecal-demo-state-brand');
const SECRET = 'dev-secret';
const MODE = process.argv[2] || 'light';
const enc = encodeURIComponent;
let ipN = 0;
const ip = () => `10.88.${Math.floor(++ipN / 200)}.${ipN % 200}`;
const post = (p, body, cookie) => fetch(BASE + p, { method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Origin: BASE, 'CF-Connecting-IP': ip(), ...(cookie ? { Cookie: cookie } : {}) } });
const admin = async (p) => (await fetch(BASE + p, { headers: { Authorization: `Bearer ${SECRET}` } })).json();
const must = async (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${await r.text()}`); return r; };

async function signIn(email) {
    const outbox = async () => (await admin(`/api/admin/accounts/outbox?email=${enc(email)}`)).emails || [];
    const before = (await outbox()).length;
    await must(await post('/api/auth/start', { email }), 'auth/start');
    const mails = await outbox();
    if (mails.length <= before) throw new Error(`no sign-in email for ${email} (5 an hour)`);
    const token = mails.at(-1).text.match(/#t=([A-Za-z0-9_-]+)/)[1];
    const v = await must(await post('/api/auth/verify', { token }), 'auth/verify');
    return v.headers.get('set-cookie').split(';')[0];
}

// This week, starting Monday, so the Week view is full whatever day it runs.
const monday = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
const at = (day, h, m = 0) => { const d = new Date(monday); d.setDate(d.getDate() + day); d.setHours(h, m, 0, 0); return d.toISOString(); };
let n = 0;
const ev = (title, day, h, m, mins, type, description = '') => ({ id: `b${++n}`, title, description, start: at(day, h, m), end: new Date(+new Date(at(day, h, m)) + mins * 60000).toISOString(), type, isAllDay: false });

const BRANDS = {
    'lotus-pine-yoga': {
        title: 'Lotus & Pine Yoga — Class schedule', owner: 'owner+yoga@demo.test', logo: 'yoga.png', labels: ['Vinyasa', 'Yin', 'Beginners', 'Hot', 'Workshop', 'Prenatal', 'Private', 'Closed'],
        settings: { theme: { preset: 'forest', accent: null, font: 'serif', embedMode: MODE }, branding: { name: 'Lotus & Pine Yoga' }, hideBranding: true },
        events: [
            ev('Sunrise Vinyasa', 0, 6, 30, 60, 1), ev('Gentle Yin', 0, 18, 0, 75, 2), ev('Yoga for Beginners', 1, 9, 0, 60, 3),
            ev('Hot Power Flow', 1, 17, 30, 60, 4), ev('Sunrise Vinyasa', 2, 6, 30, 60, 1), ev('Prenatal Yoga', 2, 10, 0, 60, 6),
            ev('Gentle Yin', 2, 19, 0, 75, 2), ev('Hot Power Flow', 3, 12, 0, 45, 4), ev('Yoga for Beginners', 3, 18, 0, 60, 3),
            ev('Sunrise Vinyasa', 4, 6, 30, 60, 1), ev('Candlelight Yin', 4, 19, 30, 75, 2), ev('Arm Balance Workshop', 5, 10, 0, 120, 5),
            ev('Community Flow (by donation)', 6, 9, 0, 75, 3),
        ],
    },
    'eastside-strikers': {
        title: 'Eastside Strikers FC — U10 & U12', owner: 'owner+soccer@demo.test', logo: 'soccer.png', labels: ['U10 practice', 'U12 practice', 'Home game', 'Away game', 'Tournament', 'Snack duty', 'Coaches', 'Field closed'],
        settings: { theme: { preset: null, accent: '#12306b', font: 'rounded', embedMode: MODE }, branding: { name: 'Eastside Strikers FC' }, hideBranding: true },
        events: [
            ev('U10 practice · Field 2', 0, 17, 0, 75, 1), ev('U12 practice · Field 1', 1, 17, 30, 90, 2), ev('U10 practice · Field 2', 2, 17, 0, 75, 1),
            ev('Coaches meeting', 2, 19, 30, 60, 7), ev('U12 practice · Field 1', 3, 17, 30, 90, 2), ev('U10 vs Riverside (home)', 5, 9, 0, 75, 3),
            ev('U12 @ Northgate (away)', 5, 11, 30, 90, 4), ev('Snack duty: Okafor family', 5, 9, 0, 60, 6), ev('Picture day', 6, 10, 0, 120, 5),
        ],
    },
    'ember-oak-coffee': {
        title: 'Ember & Oak — Events at the café', owner: 'owner+coffee@demo.test', logo: 'coffee.png', labels: ['Live music', 'Tasting', 'Open mic', 'Workshop', 'Private hire', 'Community', 'Market', 'Closed'],
        settings: { theme: { preset: 'ember', accent: null, font: 'system', embedMode: MODE }, branding: { name: 'Ember & Oak Coffee' }, hideBranding: true },
        events: [
            ev('Latte art class', 0, 18, 0, 90, 4), ev('Single-origin cupping', 1, 10, 0, 60, 2), ev('Acoustic Tuesdays', 1, 19, 0, 120, 1),
            ev('Knit & Sip circle', 2, 15, 0, 120, 6), ev('Open mic night', 3, 19, 30, 150, 3), ev('Private hire: Book launch', 4, 18, 0, 180, 5),
            ev('Saturday makers market', 5, 9, 0, 240, 7), ev('Jazz brunch trio', 6, 11, 0, 120, 1),
        ],
    },
};

const out = {};
for (const [id, b] of Object.entries(BRANDS)) {
    const options = { typeLabels: b.labels };
    let r = await fetch(`${BASE}/cal/${enc(id)}`, { method: 'POST', headers: { 'CF-Connecting-IP': ip() }, body: JSON.stringify({ title: b.title, options, events: b.events }) });
    if (r.status !== 201 && r.status !== 409) await must(r, `create ${id}`);
    const cookie = await signIn(b.owner);
    const st = await (await fetch(`${BASE}/api/pro/status?calendar=${enc(id)}`, { headers: { Cookie: cookie } })).json();
    let view = `${id}-view`;
    if (!st.locked) {
        const v = await (await post('/api/create-view', { sourceCalendarId: id, customSlug: view })).json();
        view = v.publicViewId || v.slug || view;
        await must(await post('/api/pro/trial', { calendarId: id }, cookie), `trial ${id}`);
    }
    const image = fs.readFileSync(path.join(ROOT, 'test/fixtures/brand-logos', b.logo)).toString('base64');
    const up = await (await must(await post('/api/pro/logo', { calendarId: id, image }, cookie), `logo ${id}`)).json();
    await must(await post('/api/pro/settings', { calendarId: id, settings: b.settings }, cookie), `settings ${id}`);
    out[id] = { cookie, view, logoUrl: up.logoUrl, owner: b.owner };
    console.log(`${id.padEnd(20)} ${BASE}/${id}?backend=cf   view: ${BASE}/view/${view}?backend=cf   logo: ${up.logoUrl}`);
}
fs.writeFileSync(path.join(STATE, 'brands.json'), JSON.stringify(out, null, 2));
console.log(`cookies: ${path.join(STATE, 'brands.json')}`);
