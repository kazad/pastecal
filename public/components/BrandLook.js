// Branded calendars (spike): the owner's "Look" section in Settings, for a locked (Pro) calendar.
// Theme, brand color, font, light/dark, logo, name and branding, saved owner-only through
//   POST /api/pro/settings {calendarId, settings: <partial patch>} -> {ok, settings}
//   POST /api/pro/logo     {calendarId, image: base64}              -> {ok, logoUrl, settings}
// The room then sends {t:'pro', settings} to every open tab (views and embeds too), and app.js
// applies the look (Themes.apply), so this panel never paints anything itself.
const BrandLook = {
    template: /* html */ `
        <div class="pc-set-pane pc-look" data-testid="settings-look">
            <h3 class="pc-set-h">Look <span>everyone who sees it, embeds too</span></h3>

            <div class="pc-set-field">
                <span class="pc-set-label" id="look-theme-label">Theme</span>
                <div class="pc-look-themes" role="radiogroup" aria-labelledby="look-theme-label">
                    <button v-for="t in themes" :key="t.id" type="button" role="radio" :aria-checked="preset === t.id ? 'true' : 'false'"
                        class="pc-look-theme" :class="{ on: preset === t.id }" @click="save({ theme: { preset: t.id } })" :data-testid="'look-theme-' + t.id">
                        <span class="pc-look-chip" :style="{ background: t.bg, borderColor: t.line }">
                            <span class="pc-look-chip-bar" :style="{ background: t.accent }"></span>
                            <span class="pc-look-chip-dots"><i v-for="c in t.dots" :key="c" :style="{ background: c }"></i></span>
                        </span>
                        <span class="pc-look-name">{{ t.label }}</span>
                    </button>
                </div>
            </div>

            <div class="pc-set-grid">
                <div class="pc-set-field">
                    <label class="pc-set-label" for="look-accent">Brand color</label>
                    <div class="pc-look-color">
                        <span class="pc-set-swatch pc-look-swatch" :style="{ backgroundColor: accent || 'var(--pc-accent)' }">
                            <input id="look-accent" type="color" :value="accent || '#d6124f'" @change="save({ theme: { accent: $event.target.value } })" data-testid="look-accent">
                        </span>
                        <code class="pc-look-hex">{{ accent || 'Theme color' }}</code>
                        <button v-if="accent" type="button" class="pc-set-link" @click="save({ theme: { accent: null } })">Reset</button>
                    </div>
                    <p v-if="adjusted" class="pc-look-note" data-testid="look-adjusted">Shown as {{ adjusted }} so text on it stays readable.</p>
                </div>
                <div class="pc-set-field">
                    <span class="pc-set-label" id="look-mode-label">Light or dark</span>
                    <div class="pc-seg pc-look-seg" role="radiogroup" aria-labelledby="look-mode-label">
                        <button v-for="m in modes" :key="m.id" type="button" role="radio" class="pc-seg-btn" :class="{ on: mode === m.id }"
                            :aria-checked="mode === m.id ? 'true' : 'false'" @click="save({ theme: { embedMode: m.id } })" :data-testid="'look-mode-' + m.id">{{ m.label }}</button>
                    </div>
                </div>
            </div>

            <div class="pc-set-field">
                <span class="pc-set-label" id="look-font-label">Font <b class="pc-look-tier">Teams</b></span>
                <div class="pc-look-fonts" role="radiogroup" aria-labelledby="look-font-label">
                    <button v-for="f in fonts" :key="f.id" type="button" role="radio" class="pc-look-font" :class="{ on: font === f.id }"
                        :aria-checked="font === f.id ? 'true' : 'false'" :style="{ fontFamily: f.stack || 'inherit' }"
                        @click="save({ theme: { font: f.id === 'figtree' ? null : f.id } })" :data-testid="'look-font-' + f.id">
                        <span class="pc-look-aa">Aa</span>{{ f.label }}
                    </button>
                </div>
            </div>

            <div class="pc-set-field">
                <span class="pc-set-label">Logo and name <b class="pc-look-tier">Teams</b></span>
                <div class="pc-look-logo">
                    <span class="pc-look-logo-box">
                        <img v-if="logoUrl" :src="logoUrl" alt="Your logo" data-testid="look-logo-preview">
                        <span v-else aria-hidden="true">Logo</span>
                    </span>
                    <div class="pc-look-logo-side">
                        <input class="pc-set-input" :value="name" maxlength="60" placeholder="Business name (shown beside the logo)" aria-label="Business name"
                            @change="save({ branding: { name: $event.target.value } })" data-testid="look-name">
                        <div class="pc-look-logo-actions">
                            <label class="pc-set-link pc-look-upload">{{ busyLogo ? 'Uploading…' : (logoUrl ? 'Replace logo' : 'Upload logo') }}
                                <input type="file" accept="image/png,image/jpeg,image/webp" @change="upload" data-testid="look-logo-file" :disabled="busyLogo">
                            </label>
                            <button v-if="logoUrl" type="button" class="pc-set-link" @click="save({ branding: { logoUrl: null } })" data-testid="look-logo-remove">Remove</button>
                            <span class="pc-look-muted">PNG, JPEG or WebP. Square works best.</span>
                        </div>
                    </div>
                </div>
            </div>

            <label class="pc-set-check">
                <input type="checkbox" :checked="hideBranding" @change="save({ hideBranding: $event.target.checked })" data-testid="look-hide-branding">
                Visitors see only a small “Made with pastecal” line
            </label>
            <label class="pc-set-check pc-look-locked" title="Teams plan">
                <input type="checkbox" disabled> Remove pastecal branding entirely <b class="pc-look-tier">Teams</b>
            </label>
            <p v-if="error" class="pc-pro-err" role="alert" data-testid="look-error">{{ error }}</p>
        </div>
    `,
    props: { calendarId: String, settings: Object },
    emits: ['saved'],
    data() { return { error: '', busyLogo: false }; },
    computed: {
        theme() { return (this.settings && this.settings.theme) || {}; },
        preset() { return this.theme.preset || 'classic'; },
        accent() { return this.theme.accent || null; },
        font() { return this.theme.font || 'figtree'; },
        mode() { return this.theme.embedMode || 'auto'; },
        name() { return (this.settings && this.settings.branding && this.settings.branding.name) || ''; },
        logoUrl() { return (this.settings && this.settings.branding && this.settings.branding.logoUrl) || ''; },
        hideBranding() { return !this.settings || this.settings.hideBranding !== false; },
        themes() {
            const P = Themes.PRESETS;
            const classic = { id: 'classic', label: 'Classic', bg: 'var(--pc-bg)', line: 'var(--pc-line)', accent: '#d6124f', dots: ['#3f51b5', '#e3165b', '#2e7d32', '#ff9800'] };
            return [classic, ...Object.keys(P).map((id) => ({ id, label: P[id].label, bg: P[id].light.bg, line: P[id].light.line, accent: P[id].light.accent,
                dots: [P[id].palette[0], P[id].palette[1], P[id].palette[3], P[id].palette[4]] }))];
        },
        fonts() { return Object.entries(Themes.FONTS).map(([id, f]) => ({ id, label: f.label, stack: f.stack })); },
        modes() { return [{ id: 'auto', label: 'Auto' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]; },
        // The brand color as shown, when it had to move to stay readable on this page.
        adjusted() {
            if (!this.accent) return '';
            const dark = document.documentElement.getAttribute('data-theme') === 'dark';
            const look = Themes.resolve(this.settings);
            const page = look.preset ? Themes.PRESETS[look.preset][dark ? 'dark' : 'light'].bg : (dark ? '#1e1e1e' : '#ffffff');
            const a = Themes.accessibleAccent(this.accent, page);
            return a && a.adjusted ? a.accent : '';
        },
    },
    methods: {
        async post(url, body) {
            const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const out = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(out.message || (res.status === 401 ? 'Sign in again to change the look.' : 'Could not save. Try again.'));
            return out;
        },
        async save(patch) {
            this.error = '';
            try {
                const out = await this.post('/api/pro/settings', { calendarId: this.calendarId, settings: patch });
                this.$emit('saved', out.settings);
                track(a => a.featureUsed('brand_look', Object.keys(patch.theme || patch.branding || patch)[0]));
            } catch (e) { this.error = e.message; }
        },
        // Scaled down in the browser first (at most 512px, PNG), so most logos upload as a few KB.
        async upload(e) {
            const file = e.target.files && e.target.files[0];
            e.target.value = '';
            if (!file) return;
            this.error = ''; this.busyLogo = true;
            try {
                if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPEG or WebP image.');
                const image = await BrandLook.shrink(file, 512);
                const out = await this.post('/api/pro/logo', { calendarId: this.calendarId, image });
                this.$emit('saved', out.settings);
            } catch (err) { this.error = err.message || 'Could not upload that logo.'; }
            finally { this.busyLogo = false; }
        },
    },
    shrink(file, max) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                URL.revokeObjectURL(url);
                resolve(c.toDataURL('image/png').replace(/^data:[^,]*,/, ''));
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file could not be read as an image.')); };
            img.src = url;
        });
    },
};
