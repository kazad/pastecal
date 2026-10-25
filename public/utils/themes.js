// Branded calendars (spike): the curated Pro themes and the owner's brand look, as design tokens.
//
// A theme is a token set: the same --pc-* names tokens.css defines, redefined for one look in
// light and dark. It is applied with <html data-pc-theme="<id>">; the rules are generated from
// PRESETS by css() into one <style>, so this file is the only place a preset's colors live.
// The owner's own accent and font go on <html> as inline custom properties (vars()), which beat
// the preset's rules. Everyone viewing the calendar gets the look: edit page, view link, embed.
//
// Pure functions, no DOM except apply(); unit-tested in test/unit/branded-themes.test.js, which
// also keeps PRESET_IDS equal to the server's allowlist (cloudflare/src/CalendarRoom.js).
(function (root) {
    'use strict';

    // Every preset defines the same keys in both modes. palette: categories 1-8, drawn instead of
    // the default palette for a category still on its default color (a color someone picked stays).
    const PRESETS = {
        midnight: {
            label: 'Midnight', blurb: 'Deep navy, soft neon. Night-owl dark.',
            light: { bg: '#f5f6fa', surface: '#eceef5', soft: '#e9ebf3', hover: '#e1e4ef', weekend: '#f0f1f6', line: '#dcdfe9', field: '#b1b6ca',
                text: '#1a1b26', text2: '#343b58', muted: '#565d78', accent: '#2f5fd0', accentHover: '#244bb0', onAccent: '#ffffff', link: '#1f5fc4', linkHover: '#174a9c' },
            dark: { bg: '#1a1b26', surface: '#1f2335', soft: '#232738', hover: '#292e42', weekend: '#1c1e2b', line: '#2f3449', field: '#4a5170',
                text: '#c0caf5', text2: '#a9b1d6', muted: '#8a92b8', accent: '#7aa2f7', accentHover: '#93b4fa', onAccent: '#16161e', link: '#7dcfff', linkHover: '#a4dcff' },
            palette: ['#7aa2f7', '#f7768e', '#ff9e64', '#9ece6a', '#e0af68', '#7dcfff', '#bb9af7', '#565f89'],
        },
        ember: {
            label: 'Ember', blurb: 'Warm paper, terracotta and amber.',
            light: { bg: '#fffaf4', surface: '#fbf3e8', soft: '#f7eddf', hover: '#f2e5d3', weekend: '#fcf5ec', line: '#eadccb', field: '#cdb9a2',
                text: '#2a1d14', text2: '#4a3527', muted: '#76604f', accent: '#b0421d', accentHover: '#923618', onAccent: '#ffffff', link: '#9a4310', linkHover: '#7a350d' },
            dark: { bg: '#1d1714', surface: '#27201b', soft: '#2b231e', hover: '#352b24', weekend: '#211a16', line: '#3a2f27', field: '#5c4b3e',
                text: '#f3e9df', text2: '#d9c8b8', muted: '#a8937f', accent: '#f0875a', accentHover: '#f5a17b', onAccent: '#1d1714', link: '#f5a76c', linkHover: '#f8bf92' },
            palette: ['#b0421d', '#c7741f', '#66762b', '#2f6f6a', '#a23b5a', '#a07d12', '#6b4f3a', '#4a5a7a'],
        },
        forest: {
            label: 'Forest', blurb: 'Sage and pine. Calm, outdoorsy.',
            light: { bg: '#f7f9f5', surface: '#eef3ea', soft: '#eaf0e5', hover: '#e1e9da', weekend: '#f3f6f0', line: '#dbe4d3', field: '#b3c2a8',
                text: '#18241b', text2: '#2f4034', muted: '#56665a', accent: '#2f6f4f', accentHover: '#245a3f', onAccent: '#ffffff', link: '#1d6584', linkHover: '#164f68' },
            dark: { bg: '#131a15', surface: '#1a231d', soft: '#1d2620', hover: '#243028', weekend: '#161e18', line: '#2b372e', field: '#4a5a4e',
                text: '#e3ece4', text2: '#c3d1c6', muted: '#8fa394', accent: '#6fcf97', accentHover: '#8edbad', onAccent: '#0f1a13', link: '#7cc4e0', linkHover: '#a1d6ea' },
            palette: ['#2f6f4f', '#5f7f2f', '#9a6618', '#a5482f', '#3b6e8f', '#7a5c99', '#7a5f40', '#4f5d55'],
        },
        pastel: {
            label: 'Pastel', blurb: 'Lavender air, sorbet events.',
            light: { bg: '#fdfcff', surface: '#f6f3fc', soft: '#f3effb', hover: '#ebe5f7', weekend: '#faf8fe', line: '#e7e1f3', field: '#c6bcdc',
                text: '#241f33', text2: '#3d3552', muted: '#665e7e', accent: '#6a4cc4', accentHover: '#573cab', onAccent: '#ffffff', link: '#3a5fc0', linkHover: '#2d4b9a' },
            dark: { bg: '#1c1a24', surface: '#24212e', soft: '#272432', hover: '#2f2b3a', weekend: '#1f1d28', line: '#363244', field: '#57506b',
                text: '#ece8f6', text2: '#cdc6e0', muted: '#9d95b5', accent: '#b9a6ff', accentHover: '#cbbcff', onAccent: '#1c1a24', link: '#9ec1ff', linkHover: '#bdd5ff' },
            palette: ['#a7c7e7', '#f4a6b8', '#f7c59f', '#b5e0c0', '#f9e79f', '#c3b1e1', '#9fd8d8', '#d5c4b5'],
        },
        contrast: {
            label: 'High contrast', blurb: 'Black, white, strong lines. Easiest to read.',
            light: { bg: '#ffffff', surface: '#ffffff', soft: '#f0f0f0', hover: '#e6e6e6', weekend: '#f5f5f5', line: '#767676', field: '#1c1c1c',
                text: '#000000', text2: '#111111', muted: '#333333', accent: '#0040b0', accentHover: '#002f80', onAccent: '#ffffff', link: '#0040b0', linkHover: '#002f80' },
            dark: { bg: '#000000', surface: '#0a0a0a', soft: '#141414', hover: '#1f1f1f', weekend: '#0a0a0a', line: '#8a8a8a', field: '#e0e0e0',
                text: '#ffffff', text2: '#f0f0f0', muted: '#d0d0d0', accent: '#ffd400', accentHover: '#ffe14d', onAccent: '#000000', link: '#7fc8ff', linkHover: '#a8daff' },
            palette: ['#0040b0', '#b00020', '#006b2e', '#6a1b9a', '#8a4b00', '#004d5a', '#333333', '#a3006b'],
        },
    };
    // 'classic' is pastecal's own look (tokens.css as is): no data-pc-theme at all.
    const PRESET_IDS = ['classic', ...Object.keys(PRESETS)];

    const TOKEN = { bg: '--pc-bg', surface: '--pc-surface', soft: '--pc-soft', hover: '--pc-hover', weekend: '--pc-weekend', line: '--pc-line',
        field: '--pc-field', text: '--pc-text', text2: '--pc-text-2', muted: '--pc-text-muted', accent: '--pc-accent', accentHover: '--pc-accent-hover',
        onAccent: '--pc-on-accent', link: '--pc-link', linkHover: '--pc-link-hover' };

    // System stacks only: a webfont is another host every viewer's browser would call.
    const FONTS = {
        figtree: { label: 'Figtree', stack: null },        // tokens.css default
        system: { label: 'System', stack: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
        serif: { label: 'Serif', stack: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, ui-serif, serif' },
        rounded: { label: 'Rounded', stack: 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", system-ui, sans-serif' },
    };

    // ---- color math (WCAG 2.x) ----
    const hexOk = (h) => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h);
    const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
    function luminance(h) {
        return rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
            .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
    }
    function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v + (B[i] - v) * t)); };
    const ON_LIGHT = '#ffffff', ON_DARK = '#1c1c1e';

    /**
     * A brand color made safe to use as the accent on `bg`: text on it (white or near-black,
     * whichever reads better) reaches 4.5:1, and the accent itself reaches 3:1 against the page
     * (it marks today and the main buttons). The color moves toward black or white in small steps
     * only as far as it must. -> {accent, hover, on, adjusted}
     */
    function accessibleAccent(color, bg) {
        if (!hexOk(color) || !hexOk(bg)) return null;
        const darkPage = luminance(bg) < 0.2;
        let a = color.toLowerCase();
        const on = (c) => (contrast(c, ON_LIGHT) >= contrast(c, ON_DARK) ? ON_LIGHT : ON_DARK);
        for (let i = 0; i < 40; i++) {
            const o = on(a);
            const okText = contrast(a, o) >= 4.5, okPage = contrast(a, bg) >= 3;
            if (okText && okPage) break;
            // Toward the side that helps: away from the page if the page is the problem, else away from the text.
            const towardBlack = !okPage ? !darkPage : o === ON_LIGHT;
            a = mix(a, towardBlack ? '#000000' : '#ffffff', 0.06);
        }
        const o = on(a);
        return { accent: a, hover: mix(a, darkPage ? '#ffffff' : '#000000', 0.14), on: o, adjusted: a !== color.toLowerCase() };
    }

    /**
     * The brand color as text and link color on `bg` (the app's interactive color is --pc-link:
     * buttons, the selected view, today): moved toward black on a light page, white on a dark one,
     * until it reaches 4.5:1. -> #rrggbb
     */
    function textSafe(color, bg) {
        if (!hexOk(color) || !hexOk(bg)) return null;
        const darkPage = luminance(bg) < 0.2;
        let a = color.toLowerCase();
        for (let i = 0; i < 40 && contrast(a, bg) < 4.5; i++) a = mix(a, darkPage ? '#ffffff' : '#000000', 0.06);
        return a;
    }

    /** The CSS for every preset, light and dark. data-theme="dark" is set by app.js applyTheme. */
    function css() {
        const block = (t) => Object.entries(TOKEN).map(([k, v]) => `${v}:${t[k]}`).join(';');
        return Object.entries(PRESETS).map(([id, p]) =>
            `html[data-pc-theme="${id}"]:not([data-theme="dark"]){${block(p.light)}}\nhtml[data-pc-theme="${id}"][data-theme="dark"]{${block(p.dark)}}`).join('\n');
    }

    /**
     * What a calendar's proSettings asks for. -> {preset, mode, font, accent, palette}
     * preset: an id in PRESETS or null (classic); mode: 'light' | 'dark' | null (the viewer's own
     * setting); palette: 8 colors or null; accent: the owner's #rrggbb or null.
     */
    function resolve(proSettings) {
        const t = (proSettings && proSettings.theme) || {};
        const preset = PRESETS[t.preset] ? t.preset : null;
        return {
            preset,
            mode: t.embedMode === 'light' || t.embedMode === 'dark' ? t.embedMode : null,
            font: FONTS[t.font] ? t.font : null,
            accent: hexOk(t.accent) ? t.accent.toLowerCase() : null,
            palette: preset ? PRESETS[preset].palette.slice() : null,
        };
    }

    /** The inline custom properties for a resolved look in one mode (accent and font only). */
    function vars(look, dark) {
        const out = {};
        if (look.accent) {
            const page = look.preset ? PRESETS[look.preset][dark ? 'dark' : 'light'].bg : (dark ? '#1e1e1e' : '#ffffff');
            const a = accessibleAccent(look.accent, page);
            out['--pc-accent'] = a.accent; out['--pc-accent-hover'] = a.hover; out['--pc-on-accent'] = a.on;
            const link = textSafe(look.accent, page);
            out['--pc-link'] = link; out['--pc-link-hover'] = mix(link, dark ? '#ffffff' : '#000000', 0.18);
        }
        if (look.font && FONTS[look.font].stack) out['--pc-font'] = FONTS[look.font].stack;
        return out;
    }

    const OWNED = ['--pc-accent', '--pc-accent-hover', '--pc-on-accent', '--pc-link', '--pc-link-hover', '--pc-font'];
    /** Put a resolved look (or null: pastecal's own) on <html>. */
    function apply(look, dark, doc) {
        doc = doc || (typeof document !== 'undefined' ? document : null);
        if (!doc) return;
        const html = doc.documentElement;
        if (!doc.getElementById('pc-themes')) {
            const s = doc.createElement('style'); s.id = 'pc-themes'; s.textContent = css(); doc.head.appendChild(s);
        }
        if (look && look.preset) html.setAttribute('data-pc-theme', look.preset); else html.removeAttribute('data-pc-theme');
        for (const k of OWNED) html.style.removeProperty(k);
        if (look) for (const [k, v] of Object.entries(vars(look, dark))) html.style.setProperty(k, v);
    }

    const Themes = { PRESETS, PRESET_IDS, FONTS, TOKEN, resolve, vars, css, apply, accessibleAccent, textSafe, contrast, luminance, mix };
    if (typeof module !== 'undefined' && module.exports) module.exports = Themes;
    else root.Themes = Themes;
})(typeof window !== 'undefined' ? window : globalThis);
