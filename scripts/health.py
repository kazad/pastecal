#!/usr/bin/env python3
"""
pastecal health check -- read-only, under a minute, a fraction of a cent.

    ./scripts/stats.sh health            (or: python3 scripts/health.py)

Answers "is anything wrong right now?" from the places the truth lives:
  1. the R2 backup bucket (pastecal-backups, snapshots/<calendar>/<UTC date>.json) -- every calendar
     backs itself up after a change, so the snapshots ARE the edit log: when each calendar was last
     edited, how many events it held, and (for recent ones) its contents. Read with the `cf` CLI.
  2. Google Analytics (errors by message, refused changes, blocked saves, people) -- via stats.sh
  3. Analytics Engine (first-party cal_hit: which calendars were viewed) -- via the `cf` CLI

Anything that needs a person is printed first, under ATTENTION. deploy.sh runs this after every
deploy, because a bad release shows up here within minutes (Sep 26: a series edit that saved as a
delete would have shown as an orphaned occurrence).

History: until Oct 28 2026 this read edit stamps, a history log and calendar contents from the old
Firebase database, plus its download volume. That database stopped being written to on the Cloudflare
migration, so those sections reported "0 edited, 0 problems" while ~250 calendars a week were edited.
The snapshots replace them. The net-removal check compares a calendar's newest snapshot with the one
before it (days apart), so it sees a net loss, not each individual delete.

Cheap by design: the bucket is listed once (metadata only, ~2 s); bodies are fetched only for
calendars edited in the last 24h.
"""
import json, os, re, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

BUCKET = 'pastecal-backups'
DATASET = os.environ.get('UX_DATASET', 'pastecal_events')
HERE = os.path.dirname(os.path.abspath(__file__))
NOW = time.time() * 1000
H = 3600 * 1000
FIRST_PARTY_SINCE = '2026-10-25'   # cal_hit rows exist from here; earlier windows are partial

attention = []
def flag(msg): attention.append(msg)

def is_test(cal_id): return cal_id.lower().startswith('test-')

def cf_json(args):
    """Run a cf command that prints JSON; None if it fails."""
    out = subprocess.run(['cf'] + args, capture_output=True, text=True)
    try:
        return json.loads(out.stdout)
    except Exception:
        return None

def parse_ts(s):
    try:
        return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp() * 1000
    except Exception:
        return None

def ga(body):
    out = subprocess.run([os.path.join(HERE, 'stats.sh'), 'raw', json.dumps(body)], capture_output=True, text=True)
    try:
        d = json.loads(out.stdout)
    except Exception:
        return None
    return [([x['value'] for x in r.get('dimensionValues', [])], [x['value'] for x in r.get('metricValues', [])]) for r in d.get('rows', [])]

def ae(sql):
    """Analytics Engine SQL -> list of row dicts, or None."""
    with tempfile.NamedTemporaryFile('w', suffix='.sql', delete=False) as f:
        f.write(sql + ' FORMAT JSON')
    try:
        d = cf_json(['analytics_engine', 'sql', 'query', '--file', f.name])
    finally:
        os.unlink(f.name)
    return (d or {}).get('data') if d else None

# ---------------------------------------------------------------- 1. edits (R2 snapshots)
def list_snapshots():
    rows, after = [], None
    for _ in range(200):   # 200k objects is far past anything real; stops a loop on odd output
        cmd = ['r2', 'objects', 'list', '--bucket-name', BUCKET, '--prefix', 'snapshots/', '--per-page', '1000']
        if after: cmd += ['--start-after', after]
        page = cf_json(cmd)
        if page is None: return None
        rows += page
        if len(page) < 1000: break
        after = page[-1]['key']
    return rows

objects = list_snapshots()
snaps = {}   # calendar id -> [(date, savedAt ms, events, key)] oldest first
if objects is None:
    flag("could not list the backup bucket (cf r2 objects list failed -- is `cf` logged in?); edits and data checks skipped")
else:
    for o in objects:
        m = re.match(r'snapshots/([^/]+)/(\d{4}-\d{2}-\d{2})\.json$', o['key'])
        if not m: continue
        cal_id = m.group(1)
        if is_test(cal_id): continue
        meta = o.get('custom_metadata') or {}
        t = parse_ts(meta.get('savedAt') or '') or parse_ts(o['last_modified'])
        ev = int(meta['events']) if str(meta.get('events', '')).isdigit() else None
        snaps.setdefault(cal_id, []).append((m.group(2), t, ev, o['key']))
    for lst in snaps.values(): lst.sort()

last_edit = {c: max(t for _, t, _, _ in lst if t) for c, lst in snaps.items() if any(t for _, t, _, _ in lst)}
within = lambda hours: [c for c, t in last_edit.items() if NOW - t < hours * H]
recent = within(24)
edits = {'1h': len(within(1)), '24h': len(recent), '7d': len(within(24 * 7)), '28d': len(within(24 * 28))}
newest_write = max(last_edit.values()) if last_edit else None

# The bucket going quiet is the signal the old "0 edited" stamps could not give: backups stopped, or edits did.
if objects is not None:
    if newest_write is None:
        flag('the backup bucket has no snapshots at all')
    elif NOW - newest_write > 6 * H:
        flag(f'newest backup is {(NOW - newest_write) / H:.0f}h old -- edits or backups may have stopped')
    elif edits['7d'] and edits['24h'] < 0.4 * edits['7d'] / 7:
        flag(f"edits are down: {edits['24h']} calendars edited in 24h vs ~{edits['7d'] / 7:.0f}/day this week")

# ---------------------------------------------------------------- 2. integrity (R2 snapshots)
# Net removals: newest snapshot vs the one before it, from the event counts stored on each object.
kinds_removed, wiped = {}, []
for cal_id in recent:
    lst = [s for s in snaps[cal_id] if s[2] is not None]
    if len(lst) < 2: continue
    prev, cur = lst[-2][2], lst[-1][2]
    if cur == 0 and prev >= 3:
        wiped.append((cal_id, prev))
    elif prev - cur >= 10:
        kinds_removed[cal_id] = prev - cur
for cal_id, prev in wiped:
    flag(f"/{cal_id}: every event removed ({prev} before) -- check it was deliberate")
for cal_id, n in sorted(kinds_removed.items(), key=lambda x: -x[1]):
    flag(f'/{cal_id}: {n} events fewer than in the previous backup -- check it was deliberate (Recent changes can restore)')

def newest_body(cal_id):
    key = snaps[cal_id][-1][3]
    out = subprocess.run(['cf', 'r2', 'objects', 'get', key, '--bucket-name', BUCKET], capture_output=True, text=True)
    try:
        return cal_id, json.loads(out.stdout).get('calendar')
    except Exception:
        return cal_id, None

with ThreadPoolExecutor(12) as pool:
    bodies = dict(pool.map(newest_body, recent))

problems = []
unreadable = [c for c, b in bodies.items() if b is None]
if unreadable:
    flag(f"{len(unreadable)} recent backup(s) could not be read or parsed: " + ', '.join('/' + c for c in unreadable[:5]))
for cal_id, cal in bodies.items():
    if not cal: continue
    if not (cal.get('title') or '').strip() and len(snaps[cal_id]) > 1:
        # Only a title that WAS there and got cleared is news; look at the snapshot before this one.
        out = subprocess.run(['cf', 'r2', 'objects', 'get', snaps[cal_id][-2][3], '--bucket-name', BUCKET], capture_output=True, text=True)
        try:
            before = (json.loads(out.stdout).get('calendar') or {}).get('title') or ''
        except Exception:
            before = ''
        if before.strip() not in ('', 'New Calendar'):
            problems.append(f'/{cal_id}: title "{before}" was cleared')
    evs = [e for e in (cal.get('events') or []) if e]
    series = {str(e.get('id')) for e in evs if e.get('recurrenceID') in (None, '')}
    keys = [f"{e.get('id')}|{e.get('recurrenceID') or ''}" for e in evs]
    for e in evs:
        rid = e.get('recurrenceID')
        if rid not in (None, '') and str(rid) not in series:
            problems.append(f'/{cal_id}: "{e.get("title")}" points at a repeating series that is not there')
        if not e.get('start') or not e.get('end'):
            problems.append(f'/{cal_id}: "{e.get("title")}" has no start or end')
    dups = len(keys) - len(set(keys))
    if dups:
        problems.append(f'/{cal_id}: {dups} duplicate event rows')
for p in problems:
    flag('data: ' + p)

# ---------------------------------------------------------------- 3. analytics (GA4, via stats.sh)
two_days = {'dateRanges': [{'startDate': 'yesterday', 'endDate': 'today'}]}
counts = ga({**two_days, 'dimensions': [{'name': 'eventName'}], 'metrics': [{'name': 'eventCount'}, {'name': 'totalUsers'}],
             'dimensionFilter': {'filter': {'fieldName': 'eventName', 'inListFilter': {'values': [
                 'event_added', 'calendar_created', 'sync_refused', 'sync_failed', 'js_error']}}}}) or []
ga_counts = {d[0]: (int(m[0]), int(m[1])) for d, m in counts}
errors = ga({**two_days, 'dimensions': [{'name': 'customEvent:kind'}, {'name': 'customEvent:message'}, {'name': 'customEvent:where'}],
             'metrics': [{'name': 'eventCount'}, {'name': 'totalUsers'}],
             'dimensionFilter': {'filter': {'fieldName': 'eventName', 'stringFilter': {'value': 'js_error'}}},
             'orderBys': [{'metric': {'metricName': 'eventCount'}, 'desc': True}], 'limit': 15}) or []
refused = [(d, m) for d, m in errors if d[0] == 'command_failed']
if refused:
    flag(f'{sum(int(m[0]) for _, m in refused)} change(s) refused by the event store (command_failed) -- see ERRORS')
if ga_counts.get('sync_refused', (0, 0))[0]:
    n, u = ga_counts['sync_refused']
    flag(f'{n} save(s) blocked by the write gate for {u} people (sync_refused)')
if ga_counts.get('sync_failed', (0, 0))[0]:
    flag(f"{ga_counts['sync_failed'][0]} save(s) failed to reach the server (sync_failed)")

# ---------------------------------------------------------------- 3b. active people and calendars
def active_people():
    rows = ga({'dateRanges': [{'startDate': 'yesterday', 'endDate': 'yesterday'}],
               'metrics': [{'name': 'active1DayUsers'}, {'name': 'active7DayUsers'}, {'name': 'active28DayUsers'}]})
    return [int(x) for x in rows[0][1]] if rows else None

# Calendars viewed in a browser, from the first-party cal_hit events (GA4 can no longer say: since Oct 25
# it reports every calendar page as one generic path). Complete UTC days through yesterday. A calendar is
# "shared" when 2+ new visitors reached it on one day.
def viewed_calendars():
    rows = ae(f"SELECT blob9 AS cal, toDate(timestamp) AS day, SUM(_sample_interval * double2) AS visitors "
              f"FROM {DATASET} WHERE blob1 = 'cal_hit' AND blob6 = 'view' "
              f"AND timestamp > NOW() - INTERVAL '29' DAY AND timestamp < toStartOfDay(NOW()) GROUP BY cal, day")
    if rows is None: return None
    today = datetime.now(timezone.utc).date()
    out = {}
    for label, n in (('day', 1), ('week', 7), ('month', 28)):
        per_cal = {}
        for r in rows:
            age = (today - datetime.strptime(r['day'][:10], '%Y-%m-%d').date()).days
            if 1 <= age <= n:
                per_cal[r['cal']] = max(per_cal.get(r['cal'], 0), float(r['visitors']))
        out[label] = (len(per_cal), sum(1 for v in per_cal.values() if v >= 2))
    return out

people = active_people()
viewed = viewed_calendars()

# ---------------------------------------------------------------- report
print('pastecal health --', time.strftime('%Y-%m-%d %H:%M %Z'))
print()
if attention:
    print('ATTENTION')
    for a in attention:
        print('  !', a)
else:
    print('ATTENTION  none -- nothing needs a person right now')
print()
if objects is None:
    print('EDITS          unavailable (backup bucket not readable)')
else:
    age = f", newest backup {(NOW - newest_write) / 60000:.0f} min ago" if newest_write else ''
    print(f"EDITS          calendars edited: {edits['1h']} in the last hour, {edits['24h']} in 24h, {edits['7d']} in 7 days{age}")
    print(f"BACKUPS        {len(snaps)} calendars with snapshots, {sum(len(v) for v in snaps.values())} snapshots (source: R2 {BUCKET})")
    print(f"DATA           {len([b for b in bodies.values() if b])} recently edited calendars read, "
          f"{len(problems)} problem(s), {len(wiped)} wiped, {len(kinds_removed)} with 10+ events removed")
if ga_counts:
    g = lambda k: ga_counts.get(k, (0, 0))
    print(f"ANALYTICS      today+yesterday: {g('event_added')[0]} events added by {g('event_added')[1]} people, "
          f"{g('calendar_created')[0]} calendars created, {g('js_error')[0]} browser errors, "
          f"{g('sync_refused')[0]} blocked saves  (Google Analytics: no EU visitors, no ad-blocker users)")
else:
    print('ANALYTICS      unavailable (stats.sh raw failed -- run ./scripts/stats.sh setup)')
if errors:
    print('ERRORS         (today+yesterday, by message)')
    for d, m in errors[:10]:
        kind, msg, where = d
        print(f"   {m[0]:>4}x {m[1]:>3} people  {kind or '-':<16} {(msg or '(no message)')[:70]:<70}  {where[:40]}")
print('ACTIVE         (complete days, through yesterday)')
if people:
    print(f'   people      DAU {people[0]:>5}   WAU {people[1]:>5}   MAU {people[2]:>5}   (stickiness DAU/MAU {people[0] / max(people[2], 1):.0%})')
if viewed:
    print(f"   calendars   viewed:  DAC {viewed['day'][0]:>5}   WAC {viewed['week'][0]:>5}   MAC {viewed['month'][0]:>5}   (first-party cal_hit; counted from {FIRST_PARTY_SINCE}, so MAC is partial until Nov 22)")
    print(f"               shared (2+ people in a day):  {viewed['day'][1]:>5}         {viewed['week'][1]:>5}         {viewed['month'][1]:>5}")
else:
    print('   calendars   viewed: unavailable (Analytics Engine query failed -- is `cf` logged in?)')
if objects is not None:
    print(f"               edited:  {edits['24h']:>9}   {edits['7d']:>9}   {edits['28d']:>9}   (R2 backups; rolling 24h / 7d / 28d, backups began ~Oct 21)")
print()
print('Read-only. Sources: R2 backups + Analytics Engine (cf CLI), GA4 (stats.sh). Database cost is gone with the database.')
sys.exit(1 if attention else 0)
