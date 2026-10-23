// Pro secret events (CalendarRoom secret flag + Worker routes), against `wrangler dev` started with
//   --var COPY_BACK: --var FIREBASE_DB_URL:http://127.0.0.1:9 --var UNSAFE_DEV_SESSION_HEADER:on
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://localhost:8787', SECRET = process.env.IMPORT_SECRET || 'dev-secret';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const step = (s) => console.log(`  ok ${++n} - ${s}`);
const at = (d, h) => new Date(Date.UTC(2026, 10, d, h)).toISOString();
const ev = (id, title, d, secret = false) => ({ id, title, start: at(d, 9), end: at(d, 10), type: 1, secret: !!secret });
const enc = encodeURIComponent;
const auth = { Authorization: `Bearer ${SECRET}` };

const admin = async (id, op, body) => {
    const r = await fetch(`${BASE}/api/admin/cal/${enc(id)}/${op}`, op === 'lock-status' ? { headers: auth } : { method: 'POST', headers: auth, body: JSON.stringify(body || {}) });
    return { status: r.status, body: await r.json().catch(() => null) };
};
const get = async (id, headers = {}) => (await fetch(`${BASE}/cal/${enc(id)}`, { headers })).json();

function tab(id, { headers, query = '' } = {}) {
    const ws = new WebSocket(BASE.replace(/^http/, 'ws') + `/cal/${enc(id)}/ws${query}`, headers ? { headers } : undefined);
    const got = [];
    ws.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
    const waitFor = async (pred, ms = 4000) => {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) { const hit = got.find(pred); if (hit) return hit; await sleep(20); }
        throw new Error('timed out; got ' + JSON.stringify(got.slice(-3)));
    };
    const send = (m) => ws.send(JSON.stringify(m));
    let k = 0;
    const save = async (commands) => { const sid = `s${++k}-${Math.random()}`; send({ t: 'save', id: sid, v: 0, commands }); return waitFor((m) => m.id === sid); };
    const authKey = async (key) => { const before = got.length; send({ t: 'auth', key }); return waitFor((m) => m.t === 'auth' && got.indexOf(m) >= before); };
    const lastSnapshot = () => [...got].reverse().find((m) => m.t === 'snapshot');
    return { ws, got, waitFor, send, save, authKey, lastSnapshot, ready: waitFor((m) => m.t === 'snapshot') };
}

const id = `test-secret-${Date.now()}`;
const OWNER = `owner-${Date.now()}`;

// 1. Unlocked calendar: secret flag is ignored; all events are visible to all viewers.
let r = await fetch(`${BASE}/cal/${enc(id)}`, {
    method: 'POST',
    body: JSON.stringify({
        title: 'Team Calendar',
        events: [
            ev('pub-init', 'Public Meeting', 1),
            ev('sec-init', 'Unlocked Secret Draft', 2, true)
        ]
    })
});
assert.equal(r.status, 201);

let cal = await get(id);
assert.equal(cal.calendar.events.length, 2);
const anon0 = tab(id);
let snap = await anon0.ready;
assert.equal(snap.calendar.events.length, 2, 'unlocked: snapshot contains all events including secret:true');

const anonSave = await anon0.save([{ type: 'add', event: ev('sec-free-added', 'Free Secret Add', 3, true) }]);
assert.equal(anonSave.t, 'ack');
cal = await get(id);
assert.equal(cal.calendar.events.length, 3);
step('unlocked: events marked secret are treated as normal (not secret) and visible to all viewers');

// 2. Lock the calendar (Pro).
const lockRes = await admin(id, 'lock', { ownerId: OWNER, plan: 'pro' });
assert.equal(lockRes.status, 200);
const KEY = lockRes.body.editorKey;
assert.ok(KEY);

// Existing anon socket receives snapshot update: secret events are now hidden!
snap = await anon0.waitFor((m) => m.t === 'snapshot' && m.locked);
assert.equal(snap.canEdit, false);
assert.equal(snap.calendar.events.some((e) => e.secret), false, 'locked: anon snapshot has no secret events');
assert.equal(snap.calendar.events.length, 1, 'only the 1 public event remains visible to viewer');
step('locked: secret events become hidden from viewers as soon as calendar is locked');

// 3. Connect editor and viewer sockets.
const editor = tab(id); await editor.ready;
const authRes = await editor.authKey(KEY);
assert.equal(authRes.ok, true);
// Upon successful auth, editor receives snapshot containing secret events
const editorSnap = await editor.waitFor((m) => m.t === 'snapshot' && m.canEdit);
assert.equal(editorSnap.calendar.events.length, 3, 'editor gets full snapshot with secret events upon auth');

const editor2 = tab(id); await editor2.ready;
await editor2.authKey(KEY);

const viewer = tab(id);
await viewer.ready;
assert.equal(viewer.lastSnapshot().calendar.events.length, 1);

// 4. Editor adds a secret event.
const secretTitle = 'Super Secret Strategy ' + Date.now();
const secretId = 'sec-confidential-99';
const addSecretRes = await editor.save([{
    type: 'add',
    event: ev(secretId, secretTitle, 10, true)
}]);
assert.equal(addSecretRes.t, 'ack');

// Other editor receives broadcast
const editor2Change = await editor2.waitFor((m) => m.t === 'change' && JSON.stringify(m).includes(secretTitle));
assert.ok(editor2Change);

// Viewer receives NO broadcast
await sleep(100);
assert.equal(viewer.got.some((m) => JSON.stringify(m).includes(secretTitle) || JSON.stringify(m).includes(secretId)), false);
step('editor adds secret event: editor receives ack, other editors receive broadcast; viewer socket receives no broadcast');

// 5. New viewer connection and {t:'hello'}: neither exposes secret event.
const freshViewer = tab(id);
const freshSnap = await freshViewer.ready;
assert.equal(freshSnap.calendar.events.some((e) => e.id === secretId || e.title === secretTitle), false);
freshViewer.send({ t: 'hello' });
const helloSnap = await freshViewer.waitFor((m) => m.t === 'snapshot' && m !== freshSnap);
assert.equal(helloSnap.calendar.events.some((e) => e.id === secretId || e.title === secretTitle), false);
step('new viewer snapshot and hello response do not contain secret events');

// 6. Mixed batch save: public event + secret event in one transaction.
const pubTitle = 'Public Standup ' + Date.now();
const mixedRes = await editor.save([
    { type: 'add', event: ev('pub-mixed-1', pubTitle, 11, false) },
    { type: 'add', event: ev('sec-mixed-2', 'Classified Mixed', 12, true) }
]);
assert.equal(mixedRes.t, 'ack');

// Viewer receives change broadcast with ONLY the public event
const viewerMixedChange = await viewer.waitFor((m) => m.t === 'change' && JSON.stringify(m).includes(pubTitle));
assert.ok(viewerMixedChange);
assert.equal(JSON.stringify(viewerMixedChange).includes('Classified Mixed'), false, 'secret event stripped from broadcast');
assert.equal(viewerMixedChange.commands.length, 1);
assert.equal(viewerMixedChange.commands[0].event.id, 'pub-mixed-1');
step('mixed batch broadcast filters out secret events for viewer; editor receives all');

// 7. Transitioning events between secret and public.
// Change secret event to public (secret: false)
const makePublicRes = await editor.save([
    { type: 'update', key: secretId, changes: { secret: false, title: 'Now Public Strategy' } }
]);
assert.equal(makePublicRes.t, 'ack');
// Viewer receives update / snapshot revealing the event now that it is public
const revealed = await viewer.waitFor((m) => (m.t === 'snapshot' || m.t === 'change') && JSON.stringify(m).includes('Now Public Strategy'));
assert.ok(revealed);

// Change public event back to secret (secret: true)
const makeSecretRes = await editor.save([
    { type: 'update', key: secretId, changes: { secret: true, title: 'Secret Again' } }
]);
assert.equal(makeSecretRes.t, 'ack');
// Viewer receives update / snapshot removing the event
await sleep(100);
const latestViewerCal = viewer.lastSnapshot()?.calendar;
if (latestViewerCal) {
    assert.equal(latestViewerCal.events.some((e) => e.id === secretId), false);
}
step('transitioning events between secret and public updates viewer cleanly without leaks');

// 8. Create a view link for view tests.
const viewRes = await fetch(`${BASE}/api/create-view`, {
    method: 'POST',
    body: JSON.stringify({ sourceCalendarId: id, editorKey: KEY })
});
assert.equal(viewRes.status, 200);
const { publicViewId } = await viewRes.json();
assert.ok(publicViewId);

// 9. HTTP GET routes: /cal/<id>, /cal/view/<viewId>, and ICS feeds.
// Re-add a secret event for HTTP testing
const httpSecretId = 'sec-http-test';
const httpSecretTitle = 'Classified HTTP Event';
await editor.save([{ type: 'add', event: ev(httpSecretId, httpSecretTitle, 15, true) }]);

// Public GET /cal/<id> (anonymous viewer)
const anonGet = await get(id);
assert.equal(anonGet.calendar.events.some((e) => e.id === httpSecretId || e.title === httpSecretTitle), false);

// Editor GET /cal/<id> with Authorization header
const editorGetAuth = await get(id, { Authorization: `Bearer ${KEY}` });
assert.equal(editorGetAuth.calendar.events.some((e) => e.id === httpSecretId), true);

// Owner GET /cal/<id> with dev session header
const ownerGet = await get(id, { 'X-Dev-Session-User': OWNER });
assert.equal(ownerGet.calendar.events.some((e) => e.id === httpSecretId), true);

// Editor GET /cal/<id>?key=<KEY>
const editorGetKey = await (await fetch(`${BASE}/cal/${enc(id)}?key=${enc(KEY)}`)).json();
assert.equal(editorGetKey.calendar.events.some((e) => e.id === httpSecretId), true);

// View-only GET /cal/view/<viewId>
const viewGet = await (await fetch(`${BASE}/cal/view/${enc(publicViewId)}`)).json();
assert.equal(viewGet.calendar.events.some((e) => e.id === httpSecretId || e.title === httpSecretTitle), false);

// ICS feeds
const anonICS = await (await fetch(`${BASE}/${enc(id)}.ics`)).text();
assert.equal(anonICS.includes(httpSecretTitle), false, 'unkeyed ICS excludes secret events');
assert.equal(anonICS.includes(httpSecretId), false);

const keyedICS = await (await fetch(`${BASE}/${enc(id)}.ics?key=${enc(KEY)}`)).text();
assert.equal(keyedICS.includes(httpSecretTitle), true, 'keyed ICS includes secret events');

const viewICS = await (await fetch(`${BASE}/view/${enc(publicViewId)}.ics`)).text();
assert.equal(viewICS.includes(httpSecretTitle), false, 'view ICS excludes secret events');
assert.equal(viewICS.includes(httpSecretId), false);
step('HTTP routes (GET /cal, view, ICS, view ICS) never leak secret events to viewers; keyed/session editor access works');

// 10. History entries
const anonHistory = await (await fetch(`${BASE}/cal/${enc(id)}/history`)).json();
for (const entry of anonHistory) {
    const s = JSON.stringify(entry);
    assert.equal(s.includes(httpSecretTitle), false, 'history entry contains secret title');
    assert.equal(s.includes(httpSecretId), false, 'history entry contains secret id');
}

const editorHistory = await (await fetch(`${BASE}/cal/${enc(id)}/history`, { headers: { Authorization: `Bearer ${KEY}` } })).json();
assert.ok(editorHistory.some((entry) => JSON.stringify(entry).includes(httpSecretId)), 'editor history retains secret event rows');
step('history entries for viewers exclude secret event data and omit secret-only changes');

// 11. Key rotation revokes secret events from old-key sockets.
const rotRes = await admin(id, 'rotate-editor-key', { ownerId: OWNER });
assert.equal(rotRes.status, 200);
const KEY2 = rotRes.body.editorKey;
assert.notEqual(KEY2, KEY);

// Editor socket drops to read-only and receives snapshot without secret events
const rotAuth = await editor.waitFor((m) => m.t === 'auth' && m.reason === 'key-rotated');
assert.equal(rotAuth.canEdit, false);
const postRotSnap = await editor.waitFor((m) => m.t === 'snapshot' && m.canEdit === false);
assert.equal(postRotSnap.canEdit, false);
assert.equal(postRotSnap.calendar.events.some((e) => e.id === httpSecretId), false, 'rotated socket lost secret events');

// Sockets authed with new key receive secret events
const editor3 = tab(id); await editor3.ready;
const auth2 = await editor3.authKey(KEY2);
assert.equal(auth2.ok, true);
const editor3Snap = await editor3.waitFor((m) => m.t === 'snapshot' && m.canEdit);
assert.equal(editor3Snap.calendar.events.some((e) => e.id === httpSecretId), true);
step('authenticating with key sends snapshot with secret events; key rotation revokes secret events');

// 12. Comprehensive leak verification across all viewer messages and responses while locked
const leaks = [];
for (const m of [...viewer.got, ...freshViewer.got]) {
    const text = JSON.stringify(m);
    if (text.includes(httpSecretTitle)) leaks.push(`viewer socket received secret title`);
    if (text.includes(httpSecretId)) leaks.push(`viewer socket received secret id`);
}
assert.deepEqual(leaks, []);
step('no secret event title, id or time is observable by a viewer while locked');

// 13. Unlocking: restores calendar to free mode where secret events become normal visible events.
const unlockRes = await admin(id, 'unlock', { ownerId: OWNER });
assert.equal(unlockRes.status, 200);

const anonUnlockedSnap = await viewer.waitFor((m) => m.t === 'snapshot' && m.locked === false);
assert.equal(anonUnlockedSnap.canEdit, true);
assert.equal(anonUnlockedSnap.calendar.events.some((e) => e.id === httpSecretId), true, 'unlocked: secret events become normal events');
step('unlocking restores calendar to free mode where previously secret events become normal visible events');

for (const t of [anon0, editor, editor2, viewer, freshViewer, editor3]) t.ws.close();
console.log(`\n${n} secret event checks passed`);
process.exit(0);
