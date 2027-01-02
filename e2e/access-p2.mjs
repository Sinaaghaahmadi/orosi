// Run against the local panel dev server. Authentication calls never reach a real user.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const origin = 'http://localhost:3002';
try {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  let requests = 0;
  await page.route('**/api/auth/otp/request', route => {
    requests++;
    return route.fulfill({ json: { sent: true, ttlSeconds: 120, retryAfterSeconds: 3, demo: false } });
  });
  await page.goto(origin + '/app', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const submit = page.locator('button[type=submit]');
  assert(await submit.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const size of [100, 140]) {
      await page.evaluate(n => { document.documentElement.style.fontSize = n + '%'; }, size);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + '/' + size);
    }
  }
  await page.fill('#phone', '۰۹۹۹۹۹۹۹۹۹۹');
  await submit.click();
  const resend = page.getByRole('button', { name: /ارسال مجدد/ });
  await resend.waitFor();
  assert(await resend.isDisabled());
  await page.fill('#code', '123456');
  await resend.click();
  await page.waitForFunction(() => document.querySelector('#code')?.value === '');
  assert.equal(requests, 2);
  console.log('PASS sign-in layout, Persian digits, countdown, resend');

  // A new local browser profile ensures no other application's data is changed.
  await page.goto(origin + '/app/offline', { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await caches.open('unrelated-app');
    await caches.open('orosi-shell-v2');
    await navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' });
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const keys = await page.evaluate(() => caches.keys());
  assert(keys.includes('unrelated-app'));
  assert(!keys.includes('orosi-shell-v2'));
  const target = origin + '/app/statements?source=test';
  await context.setOffline(true);
  await page.goto(target, { waitUntil: 'commit' });
  await page.getByText('تلاش دوباره').waitFor();
  await context.setOffline(false);
  const reload = page.waitForRequest(req => req.isNavigationRequest() && req.url() === target);
  await page.getByText('تلاش دوباره').click();
  await reload;
  console.log('PASS isolated cache cleanup and retry with original query');
} finally {
  await browser.close();
}
