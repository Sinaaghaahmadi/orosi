// Local panel only. Every API response is synthetic, including submission.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(90000);
  const memberships = ['A', 'B', 'B'].map((id, i) => ({
    id: String(i), role: 'OWNER', building: { id, name: 'برج ' + id, slug: id },
    unit: { id: String(i), number: ['101', '201', '202'][i], floor: 1, areaM2: '50' },
  }));
  const { building, unit } = memberships[2];
  const statement = {
    id: 'sample', status: 'PARTIAL', amountRial: '10000000', outstandingRial: '6000000',
    building, unit, lines: [], hash: '123456789abcdef', period: { label: 'مهر' },
    dueDate: '2030-01-01', issuedAt: '2026-10-01',
  };
  const responses = {
    'auth/me': { id: 'resident', displayName: 'نمونه', memberships },
    'statements/sample': statement,
    'buildings/B/services/tickets': { available: ['ACCOUNTANT'], tickets: [] },
    'buildings/B/dues/mine': {
      units: memberships.slice(1).map(m => ({ ...m.unit, owedRial: '6000000' })),
      clearances: [], payments: [], reports: [],
    },
  };
  const calls = [];
  await page.route('**/api/**', route => {
    const path = route.request().url().split('/api/')[1];
    calls.push(path);
    return route.fulfill({ json: responses[path] ?? [] });
  });
  await page.goto('http://localhost:3002/app/statements/sample');
  const question = page.getByRole('link', { name: /پرسش درباره/ });
  assert.equal(await question.getAttribute('href'), '/app/support?statement=sample');
  const link = page.locator('a[href*="dues?"]');
  assert.equal(await link.getAttribute('href'), '/app/dues?statement=sample');
  assert.match(await page.locator('body').innerText(), /۶۰۰٬۰۰۰/);
  await link.click();
  const change = page.getByRole('button', { name: /تغییر ساختمان به/ });
  await change.waitFor();
  assert.equal(await page.locator('#amt').count(), 0);
  await change.click();
  assert.equal(await page.locator('#amt').inputValue(), '');
  assert.match(await page.locator('form').innerText(), /۲۰۲/);
  assert(!calls.includes('buildings/A/dues/mine'));
  await page.fill('#amt', '120000');
  await page.fill('#ref', 'TEST-2041');
  const submit = page.locator('form button[type=submit]');
  await submit.click();
  await page.getByText('اصلاح اطلاعات').waitFor();
  const pending = page.waitForRequest('**/buildings/B/dues/report');
  await submit.click();
  const body = (await pending).postDataJSON();
  assert.equal(body.unitId, '2');
  assert.equal(body.statementId, 'sample');
  assert.equal(body.amountRial, '1200000');
  assert.equal(body.expectedOutstandingRial, '6000000');
  console.log('PASS statement → building B → unit 202 → simulated report');
  await page.goto('http://localhost:3002/app/support?statement=sample');
  assert.match(await page.locator('input[name=subject]').inputValue(), /۲۰۲/);
  assert.match(await page.locator('textarea[name=body]').inputValue(), /sample/);
  assert(!calls.includes('buildings/A/services/tickets'));
  let available = false;
  await page.route('**/api/vc/example', route => !available
    ? route.fulfill({ status: 503, json: { message: 'Unavailable' } })
    : route.fulfill({ json: { valid: false } }));
  await page.goto('http://localhost:3002/app/c/example');
  await page.getByText(/اعتبار گواهی هنوز مشخص نیست/).waitFor();
  assert.equal(await page.getByText(/پیدا نشد/).count(), 0);
  available = true;
  await page.getByRole('button', { name: 'تلاش دوباره' }).click();
  await page.getByText(/با این کد پیدا نشد/).waitFor();
  console.log('PASS contextual support and certificate retry');
} finally {
  await browser.close();
}
