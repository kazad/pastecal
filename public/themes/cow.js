/* Cow theme (SPIKE, branch theme-spike): the parts CSS cannot make on its own.
   1. A banner above the calendar: the calendar's title (data, so not CSS `content:`), a tagline and a mascot.
   2. An emoji per event type, chosen from the calendar's type LABELS (Work -> laptop). The calendar only puts the
      type number on an event (data-type), so the label lookup happens here and lands as one generated <style>.
   It reads the app's state from the mounted Vue root (#app._vnode.component, a Vue internal) -- a spike shortcut; a real theme API
   would hand these to the theme instead. */
(function () {
    'use strict';
    // First match wins; a label is matched by words in it, so "Kids' school" and "School" both get the books.
    const EMOJI = [
        [/birthday|bday|party/i, '🎂'], [/work|job|office|meeting/i, '💻'], [/school|class|study|homework/i, '📚'],
        [/family|mom|dad|kids|home/i, '🧁'], [/personal|me|self|date/i, '❤️'], [/gym|sport|soccer|run|fitness/i, '🌱'],
        [/trip|travel|vacation|holiday/i, '✈️'], [/food|dinner|lunch|brunch/i, '🍓'],
    ];
    const emojiFor = (label) => {
        if (!label || /^Type \d+$/.test(label)) return '';
        const hit = EMOJI.find(([re]) => re.test(label));
        return hit ? hit[1] : '🌼';
    };

    const root = () => { const el = document.getElementById('app'); const c = el && el._vnode && el._vnode.component; return c && c.proxy; };

    // ---- 2. emoji per type ------------------------------------------------------------------
    const style = document.createElement('style');
    style.id = 'cow-theme-types';
    document.head.appendChild(style);
    let lastLabels = '';
    function paintTypes(vm) {
        const labels = (vm.localSettings && vm.localSettings.typeLabels) || [];
        const key = JSON.stringify(labels);
        if (key === lastLabels) return;
        lastLabels = key;
        style.textContent = labels.map((l, i) => {
            const e = emojiFor(l);
            return e ? `[data-pc-theme="cow"] .nc [data-type="${i + 1}"] { --cow-emoji: "${e}"; }` : '';
        }).join('\n');
    }

    // ---- 1. the banner ----------------------------------------------------------------------
    const MASCOT = `
<svg class="cow-mascot" viewBox="0 0 220 180" aria-hidden="true" focusable="false">
  <g stroke="#3b2a30" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
    <path d="M70 40 Q60 12 74 8 Q80 24 84 36" fill="#e9c48a"/>
    <path d="M150 40 Q160 12 146 8 Q140 24 136 36" fill="#e9c48a"/>
    <ellipse cx="38" cy="66" rx="30" ry="16" transform="rotate(-20 38 66)" fill="#fff"/>
    <ellipse cx="40" cy="66" rx="18" ry="8" transform="rotate(-20 40 66)" fill="#f7a8bf" stroke="none"/>
    <ellipse cx="182" cy="66" rx="30" ry="16" transform="rotate(20 182 66)" fill="#fff"/>
    <ellipse cx="180" cy="66" rx="18" ry="8" transform="rotate(20 180 66)" fill="#f7a8bf" stroke="none"/>
    <path d="M52 78 Q50 30 110 28 Q170 30 168 78 Q172 120 150 132 L70 132 Q48 120 52 78 Z" fill="#fff"/>
    <path d="M60 60 Q66 34 96 32 Q104 46 92 58 Q80 72 62 70 Z" fill="#2b2326" stroke="none"/>
    <path d="M150 44 Q164 52 162 70 Q148 70 144 58 Z" fill="#2b2326" stroke="none"/>
    <ellipse cx="110" cy="132" rx="60" ry="38" fill="#f9b6c9"/>
    <ellipse cx="88" cy="132" rx="9" ry="12" fill="#e07a98" stroke="none"/>
    <ellipse cx="132" cy="132" rx="9" ry="12" fill="#e07a98" stroke="none"/>
    <path d="M78 84 Q86 76 94 84" fill="none"/>
    <path d="M126 84 Q134 76 142 84" fill="none"/>
    <path d="M98 156 Q110 164 122 156" fill="none" stroke-width="3.5"/>
  </g>
  <ellipse cx="70" cy="100" rx="9" ry="5" fill="#f7a8bf" opacity=".8"/>
  <ellipse cx="150" cy="100" rx="9" ry="5" fill="#f7a8bf" opacity=".8"/>
  <g transform="translate(176 150)"><circle r="7" fill="#fff" stroke="#e9c48a" stroke-width="2"/><circle r="3" fill="#f9c74f"/></g>
</svg>`;
    let banner = null;
    function ensureBanner(vm) {
        const home = document.querySelector('#app .pc-home');
        if (!home) return;
        if (!banner) {
            banner = document.createElement('section');
            banner.className = 'cow-banner';
            banner.setAttribute('aria-label', 'Calendar banner');
            banner.innerHTML = '<div class="cow-banner-text"><p class="cow-banner-title"></p>'
                + '<p class="cow-banner-tag">A delightfully easy calendar. <span aria-hidden="true">♥</span></p></div>' + MASCOT;
        }
        // Vue owns #app's children; if a re-render dropped the banner, put it back above the calendar.
        if (banner.nextElementSibling !== home) { home.parentNode.insertBefore(banner, home); window.dispatchEvent(new Event('resize')); }
        const title = (vm.calendar && vm.calendar.title) || 'My calendar';
        const t = banner.querySelector('.cow-banner-title');
        if (t.textContent !== title) t.textContent = title;
    }

    function tick() {
        const vm = root();
        if (!vm) return;
        paintTypes(vm);
        ensureBanner(vm);
    }
    // Cheap and robust for a spike: the app renders asynchronously and re-renders often.
    const start = () => { tick(); new MutationObserver(() => requestAnimationFrame(tick)).observe(document.getElementById('app') || document.body, { childList: true, subtree: true }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 0)); else setTimeout(start, 0);
})();
