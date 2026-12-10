// End-to-end smoke test through ONE origin (landing): / landing, /app panel, /api API.
// Usage: BASE=https://example.vercel.app node smoke.mjs   (MUTATE=1 also approves an expense, closes and publishes a month)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/home/claude/.npm-global/lib/node_modules/playwright');

const BASE = (process.env.BASE ?? 'http://localhost:3000').replace(/\/$/, '');
const MUTATE = process.env.MUTATE === '1';
const CODE = process.env.CODE ?? '123456';
const results = [];
const ok = (name, detail = '') => { results.push(['✔', name, detail]); console.log('✔', name, detail); };
const fail = (name, detail = '') => { results.push(['✘', name, detail]); console.log('✘', name, detail); };

const browser = await chromium.launch({ channel: 'chrome', headless: true });

const sessions = new Map(); // phone → storageState (the API allows one OTP per phone per 30 s)
async function ctx(viewport = { width: 390, height: 844 }, phone) {
  const c = await browser.newContext({ viewport, locale: 'fa-IR', storageState: phone ? sessions.get(phone) : undefined });
  const page = await c.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return { c, page, errors };
}

async function signIn(page, phone) {
  if (sessions.has(phone)) {
    await page.goto(`${BASE}/app/home`, { waitUntil: 'networkidle' });
    return;
  }
  await page.goto(`${BASE}/app`, { waitUntil: 'networkidle' });
  await page.fill('#phone', phone);
  await page.getByRole('button', { name: 'دریافت کد ورود' }).click();
  await page.waitForSelector('#code', { timeout: 20000 });
  await page.fill('#code', CODE);
  await page.getByRole('button', { name: 'ورود', exact: true }).click();
  await page.waitForURL(/\/app\/home/, { timeout: 30000 });
  sessions.set(phone, await page.context().storageState());
}

// ---- landing ----
{
  const { c, page, errors } = await ctx({ width: 1440, height: 900 });
  for (const path of ['/', '/en', '/story', '/en/story', '/month', '/buildings', '/name']) {
    const r = await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
    r?.status() === 200 ? ok(`landing ${path}`) : fail(`landing ${path}`, String(r?.status()));
  }
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  const signin = page.locator('a.signin');
  if (await signin.count()) {
    await signin.click();
    await page.waitForURL(/\/app\/?$/, { timeout: 20000 });
    (await page.locator('#phone').count()) ? ok('landing → ورود → panel sign-in') : fail('landing → ورود', page.url());
  } else fail('landing sign-in link missing');
  errors.length ? fail('landing console errors', errors.slice(0, 3).join(' | ')) : ok('landing: 0 console errors');
  await c.close();
}

// ---- API direct ----
{
  const { c, page } = await ctx();
  const r = await page.goto(`${BASE}/api/health`);
  const body = await r?.text();
  body?.includes('"db":"ok"') ? ok('/api/health', body) : fail('/api/health', body ?? '');
  const d = await page.goto(`${BASE}/api/docs`);
  d?.status() === 200 ? ok('/api/docs (Swagger)') : fail('/api/docs', String(d?.status()));
  await c.close();
}

// ---- roles ----
const roles = [
  ['OWNER', '09120000001', ['/app/home', '/app/statements', '/app/building', '/app/help']],
  ['MANAGER', '09120000002', ['/app/home', '/app/console', '/app/console/units', '/app/console/close', '/app/building']],
  ['ACCOUNTANT', '09120000003', ['/app/home', '/app/console', '/app/console/close']],
  ['BOARD', '09120000004', ['/app/home', '/app/console', '/app/building']],
  ['ADMIN', '09120000009', ['/app/home']],
];
for (const [role, phone, paths] of roles) {
  const { c, page, errors } = await ctx(undefined, phone);
  try {
    await signIn(page, phone);
    ok(`${role}: sign-in (OTP) → home`);
    const cookies = await c.cookies();
    cookies.some((k) => k.name === 'orosi_session' && k.httpOnly) ? ok(`${role}: httpOnly session cookie on ${new URL(BASE).host}`) : fail(`${role}: session cookie`);
    for (const p of paths) {
      await page.goto(`${BASE}${p}`, { waitUntil: 'networkidle' });
      const crit = await page.locator('.banner.crit').count();
      crit ? fail(`${role}: ${p}`, await page.locator('.banner.crit').first().innerText()) : ok(`${role}: ${p}`);
    }
    if (role === 'OWNER') {
      await page.goto(`${BASE}/app/statements`, { waitUntil: 'networkidle' });
      const link = page.getByText(/· واحد/).first();
      if (await link.count()) {
        await link.click();
        await page.waitForURL(/\/app\/statements\/.+/, { timeout: 20000 });
        await page.waitForLoadState('networkidle');
        ok('OWNER: statement detail opens', page.url().replace(BASE, ''));
      } else fail('OWNER: no statement link');
    }
  } catch (e) {
    fail(`${role}: flow`, String(e).slice(0, 200));
  }
  errors.length ? fail(`${role}: console errors`, errors.slice(0, 3).join(' | ')) : ok(`${role}: 0 console errors`);
  await c.close();
}

// ---- actions (mutating) ----
if (MUTATE) {
  // board member approves the pending band-C expense (seed has 1 of 2)
  {
    const { c, page, errors } = await ctx(undefined, '09120000005');
    try {
      await signIn(page, '09120000005');
      await page.goto(`${BASE}/app/console`, { waitUntil: 'networkidle' });
      const exp = page.getByText(/سطح [ABC]/).first();
      if (await exp.count()) {
        await exp.click();
        await page.waitForURL(/console\/expenses\//);
        await page.waitForLoadState('networkidle');
        await page.getByRole('button', { name: 'تأیید هزینه' }).click();
        await page.waitForSelector('.banner', { timeout: 20000 });
        const msg = await page.locator('.banner').first().innerText();
        msg.includes('تأیید') ? ok('BOARD: approve expense', msg) : fail('BOARD: approve expense', msg);
      } else ok('BOARD: no pending expense (already approved earlier)');
    } catch (e) { fail('BOARD: approve flow', String(e).slice(0, 200)); }
    errors.length ? fail('BOARD approve: console errors', errors.slice(0, 3).join(' | ')) : ok('BOARD approve: 0 console errors');
    await c.close();
  }
  // accountant closes the open month, then publish (manager/board)
  for (const [role, phone] of [['ACCOUNTANT', '09120000003'], ['MANAGER', '09120000002']]) {
    const { c, page, errors } = await ctx(undefined, phone);
    try {
      await signIn(page, phone);
      await page.goto(`${BASE}/app/console/close`, { waitUntil: 'networkidle' });
      const closeBtn = page.getByRole('button', { name: /^بستن / });
      if (await closeBtn.count()) {
        await closeBtn.click();
        await page.getByRole('button', { name: 'قفل کردن دوره' }).click();
        await page.waitForTimeout(4000);
        const t = await page.locator('main').innerText();
        ok(`${role}: close month`, (t.match(/صورت‌حساب[^\n]*/) ?? [''])[0]);
      }
      const pub = page.getByRole('button', { name: 'انتشار گزارش (ساعت ارسی)' });
      if (await pub.count()) {
        await pub.click();
        await page.waitForTimeout(3000);
        (await page.getByText('منتشرشده').count()) ? ok(`${role}: publish`) : fail(`${role}: publish`, (await page.locator('.banner').allInnerTexts()).join(' | '));
      }
      const crit = await page.locator('.banner.crit').allInnerTexts();
      if (crit.length) fail(`${role}: close/publish error`, crit.join(' | '));
    } catch (e) { fail(`${role}: close flow`, String(e).slice(0, 200)); }
    errors.length ? fail(`${role} close: console errors`, errors.slice(0, 3).join(' | ')) : ok(`${role} close: 0 console errors`);
    await c.close();
  }
}

await browser.close();
const failed = results.filter((r) => r[0] === '✘');
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
