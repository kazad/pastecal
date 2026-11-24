/**
 * Errors that are not ours (an in-app browser's injected bridge, a wallet extension, Safari's webview handler, the
 * browser's own ResizeObserver notice, a cross-origin "Script error." with no file) are not reported as js_error:
 * they buried the real ones in `stats.sh errors` (Nov 2026). Real errors still are.
 *
 * Run: node --test test/unit/error-noise.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../public/app.js'), 'utf8');
const NOISE = new Function(`return ${src.match(/const NOISE = (\/.*\/i);/)[1]};`)();

test('the third-party errors seen on pastecal.com are filtered', () => {
    for (const m of [
        'Object Not Found Matching Id:3, MethodName:update, ParamCount:4',
        'Script message handler is unavailable',
        "undefined is not an object (evaluating 'window.ethereum.selectedAddress = undefined')",
        'ResizeObserver loop completed with undelivered notifications.',
        'ResizeObserver loop limit exceeded',
        "undefined is not an object (evaluating 'window.__firefox__.reader')",
        "Can't find variable: _AutofillCallbackHandler",
        'Invalid EIP-6963 RequestProviderEvent object received from eip6963:requestProvider event.',
    ]) assert.ok(NOISE.test(m), m);
});

test('our own errors are still reported', () => {
    for (const m of [
        "Cannot read properties of undefined (reading 'Subject')",
        'LockBadge is not defined',
        'slugFromPath is not a function',
        'sync_refused',
    ]) assert.ok(!NOISE.test(m), m);
});

test('report() drops a bare cross-origin "Script error." and the noise list, and keeps the rest', () => {
    assert.match(src, /NOISE\.test\(String\(message\)\) \|\| \(message === 'Script error\.' && where === 'unknown'\)\) return;/);
});
