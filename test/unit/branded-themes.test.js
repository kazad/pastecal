// Branded calendars (spike): the curated Pro themes stay readable, a brand color is made safe
// before it becomes the accent, and the client's preset list is the server's allowlist.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Themes = require('../../public/utils/themes.js');
const ScheduleAdapter = require('../../public/services/ScheduleAdapter.js');

const { PRESETS, contrast } = Themes;

test('every preset meets WCAG AA for text, links and the accent, in light and dark', () => {
  const fails = [];
  for (const [id, p] of Object.entries(PRESETS)) {
    for (const mode of ['light', 'dark']) {
      const t = p[mode];
      for (const k of ['text', 'text2', 'muted', 'link']) {
        const r = contrast(t[k], t.bg);
        if (r < 4.5) fails.push(`${id}/${mode} ${k} on bg ${r.toFixed(2)}`);
      }
      const on = contrast(t.accent, t.onAccent);
      if (on < 4.5) fails.push(`${id}/${mode} onAccent on accent ${on.toFixed(2)}`);
      const page = contrast(t.accent, t.bg);
      if (page < 3) fails.push(`${id}/${mode} accent on bg ${page.toFixed(2)}`);
    }
  }
  assert.deepEqual(fails, []);
});

test('every preset defines every token in both modes, and 8 event colors', () => {
  for (const [id, p] of Object.entries(PRESETS)) {
    for (const mode of ['light', 'dark']) assert.deepEqual(Object.keys(p[mode]).sort(), Object.keys(Themes.TOKEN).sort(), `${id}/${mode}`);
    assert.equal(p.palette.length, 8, id);
  }
});

test('every preset event color reaches 4.5:1 with the text color the app picks for it', () => {
  const fails = [];
  for (const [id, p] of Object.entries(PRESETS)) {
    for (const c of p.palette) {
      const r = contrast(c, ScheduleAdapter.onColor(c));
      if (r < 4.5) fails.push(`${id} ${c} ${r.toFixed(2)}`);
    }
  }
  assert.deepEqual(fails, []);
});

test('a brand color becomes an accent with 4.5:1 text on it and 3:1 against the page', () => {
  const brands = ['#ffd400', '#00b3a4', '#ff6600', '#e91e63', '#8bc34a', '#ffffff', '#000000', '#7c3aed', '#0ea5e9', '#d6124f'];
  for (const bg of ['#ffffff', '#1e1e1e', PRESETS.midnight.dark.bg, PRESETS.ember.light.bg]) {
    for (const b of brands) {
      const a = Themes.accessibleAccent(b, bg);
      assert.ok(contrast(a.accent, a.on) >= 4.5, `${b} on ${bg}: text ${contrast(a.accent, a.on).toFixed(2)}`);
      assert.ok(contrast(a.accent, bg) >= 3, `${b} on ${bg}: page ${contrast(a.accent, bg).toFixed(2)}`);
      const link = Themes.textSafe(b, bg);
      assert.ok(contrast(link, bg) >= 4.5, `${b} as a link on ${bg}: ${contrast(link, bg).toFixed(2)}`);
    }
  }
  // A color that already works is left alone.
  const ok = Themes.accessibleAccent('#2f6f4f', '#ffffff');
  assert.equal(ok.accent, '#2f6f4f'); assert.equal(ok.adjusted, false);
  // A pale one is deepened, and says so.
  assert.equal(Themes.accessibleAccent('#ffd400', '#ffffff').adjusted, true);
});

test('resolve() reads only known values from proSettings', () => {
  assert.deepEqual(Themes.resolve(null), { preset: null, mode: null, font: null, accent: null, palette: null });
  const r = Themes.resolve({ theme: { preset: 'ember', accent: '#AA3300', font: 'serif', embedMode: 'dark' } });
  assert.equal(r.preset, 'ember'); assert.equal(r.mode, 'dark'); assert.equal(r.font, 'serif'); assert.equal(r.accent, '#aa3300');
  assert.equal(r.palette.length, 8);
  const junk = Themes.resolve({ theme: { preset: 'evil', accent: 'red', font: 'comic', embedMode: 'auto' } });
  assert.deepEqual(junk, { preset: null, mode: null, font: null, accent: null, palette: null });
});

test('the generated CSS scopes light rules away from dark mode', () => {
  const css = Themes.css();
  for (const id of Object.keys(PRESETS)) {
    assert.ok(css.includes(`html[data-pc-theme="${id}"]:not([data-theme="dark"])`), id);
    assert.ok(css.includes(`html[data-pc-theme="${id}"][data-theme="dark"]`), id);
  }
});

test('the preset and font lists match the server allowlist (CalendarRoom.js)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../cloudflare/src/CalendarRoom.js'), 'utf8');
  const list = (name) => {
    const m = src.match(new RegExp(`const ${name} = \\[([^\\]]+)\\]`));
    assert.ok(m, `${name} not found in CalendarRoom.js`);
    return [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
  };
  assert.deepEqual(list('THEME_PRESETS'), Themes.PRESET_IDS);
  assert.deepEqual(list('FONTS'), Object.keys(Themes.FONTS));
});
