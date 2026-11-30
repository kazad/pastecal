// Local screenshots for the Pro Unlimited UI (not a test): wrangler dev on BASE + fake Stripe on FAKE_PORT.
import { chromium } from 'playwright';
import { startFakeStripe, signStripe } from './fake-stripe.mjs';
const BASE = process.env.BASE, OUT = process.env.OUT, run = Date.now().toString(36);
const fake = await startFakeStripe(Number(process.env.FAKE_PORT));
const post = (p, b, cookie) => fetch(BASE + p, { method: 'POST', body: JSON.stringify(b), headers: { 'Content-Type': 'application/json', Origin: BASE, ...(cookie ? { Cookie: cookie } : {}) } });
const admin = (p) => fetch(BASE + p, { headers: { Authorization: 'Bearer dev-secret' } }).then((r) => r.json());
async function signIn(email) {
  await post('/api/auth/start', { email });
  const t = (await admin(`/api/admin/accounts/outbox?email=${encodeURIComponent(email)}`)).emails.at(-1).text.match(/#t=([A-Za-z0-9_-]+)/)[1];
  const r = await post('/api/auth/verify', { token: t });
  return { token: r.headers.get('set-cookie').split(';')[0].split('=')[1], userId: (await admin(`/api/admin/accounts/lookup?email=${encodeURIComponent(email)}`)).user.id };
}
const mk = (id, title) => fetch(`${BASE}/cal/${id}`, { method: 'POST', body: JSON.stringify({ title, options: {}, events: [] }) });
const cA = `shot-a-${run}`, cB = `shot-b-${run}`; await mk(cA, 'Soccer practice'); await mk(cB, 'Book club');
const ann = await signIn(`shots-${run}@example.com`);
const sid = `sub_shot_${run}`;
fake.subs.set(sid, { id: sid, object: 'subscription', status: 'active', customer: 'cus_shot', created: Math.floor(Date.now() / 1000),
  metadata: { plan: 'unlimited', user_id: ann.userId, lock_calendar: cA },
  items: { data: [{ current_period_end: 1830000000, price: { id: 'price_fake_unl_yearly', recurring: { interval: 'year' } } }] } });
const body = JSON.stringify({ id: `evt_shot_${run}`, type: 'customer.subscription.created', data: { object: { id: sid } } });
await fetch(BASE + '/api/stripe/webhook', { method: 'POST', body, headers: { 'Stripe-Signature': signStripe('fake-webhook-secret', body) } });

const browser = await chromium.launch();
const shoot = async (ctx, path, file, fn, vp = { width: 1440, height: 900 }) => {
  const page = await ctx.newPage(); await page.setViewportSize(vp);
  await page.goto(BASE + path); await page.waitForTimeout(1500);
  await fn(page); await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${file}` }); await page.close();
};
const anon = await browser.newContext();
const owner = await browser.newContext();
await owner.addCookies([{ name: 'pc_session', value: ann.token, domain: 'localhost', path: '/', httpOnly: true, secure: false }]);
// Anyone: the Go Pro card, then the Get Pro view with the plan choice on Unlimited.
if (!process.env.SKIP) await shoot(anon, `/${cB}?backend=cf`, 'share-gopro-card.png', async (p) => { await p.getByTestId('share-pill-more').click(); });
await shoot(anon, `/${cB}?backend=cf`, 'share-getpro-unlimited.png', async (p) => {
  await p.getByTestId('share-pill-more').click(); await p.getByTestId('share-get-pro').click(); await p.waitForTimeout(800);
  await p.getByTestId('pro-plan-unlimited').click();
});
// The Unlimited owner on an unlocked calendar: one click.
await shoot(owner, `/${cB}?backend=cf`, 'share-unlimited-card.png', async (p) => { await p.getByTestId('share-pill-more').click(); });
await shoot(owner, `/${cB}?backend=cf`, 'share-unlimited-locked.png', async (p) => {
  await p.getByTestId('share-pill-more').click(); await p.getByTestId('share-unlimited-lock').click(); await p.waitForTimeout(2500);
});
const st = await (await fetch(`${BASE}/api/admin/cal/${cB}/lock-status`, { headers: { Authorization: 'Bearer dev-secret' } })).json();
console.log('cB locked after one click:', st.locked, st.ownerId === ann.userId);
// The logo menu shows the plan.
await shoot(owner, `/${cA}?backend=cf`, 'logo-menu-plan.png', async (p) => { await p.evaluate(() => { document.querySelector('#app')._vnode.component.proxy.showRecents = true; }); await p.waitForTimeout(1500); await p.locator('[data-testid=account-section]').last().scrollIntoViewIfNeeded(); });
// Pricing, desktop and phone, with Unlimited picked in Get Pro.
await shoot(anon, '/pricing', 'pricing-desktop.png', async (p) => { await p.locator('.plans').scrollIntoViewIfNeeded(); });
await shoot(anon, '/pricing', 'pricing-getpro-unlimited.png', async (p) => { await p.click('.plan [data-plan=unlimited]'); await p.waitForTimeout(900); });
await shoot(anon, '/pricing', 'pricing-phone-unlimited-card.png', async (p) => { await p.locator('h3:text("Pro Unlimited")').scrollIntoViewIfNeeded(); }, { width: 390, height: 844 });
const wide = await anon.newPage(); await wide.setViewportSize({ width: 390, height: 844 }); await wide.goto(BASE + '/pricing');
console.log('phone horizontal scroll:', await wide.evaluate(() => document.documentElement.scrollWidth > innerWidth));
await browser.close(); fake.close();
