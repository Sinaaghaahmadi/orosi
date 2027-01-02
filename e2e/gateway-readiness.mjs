import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';

assert.equal(process.env.LOCAL_TRIAL, 'yes', 'Use only with disposable local demo services');
const {chromium} = createRequire(import.meta.url)('playwright');
const {Client} = createRequire(new URL('../apps/api/package.json', import.meta.url))('pg');
const db = new Client({connectionString:'postgresql://orosi@127.0.0.1:55441/postgres'});
const base = 'http://localhost:3002';
const browser = await chromium.launch({executablePath:process.env.CHROME_BIN});
try {
  await db.connect();
  const [tenant] = (await db.query(`
    SELECT a.phone,u.id,b.id AS building,sum(l."debitRial"-l."creditRial") AS due
    FROM "User" a JOIN "Membership" m ON m."userId"=a.id
    JOIN "Unit" u ON u.id=m."unitId" JOIN "Building" b ON b.id=m."buildingId"
    JOIN "JournalLine" l ON l."unitId"=u.id
    WHERE l.account='receivable' AND b.slug LIKE 'demo-%' AND m.role='TENANT'
      AND NOT EXISTS (SELECT 1 FROM "TrialOrder" t WHERE t."userId"=a.id)
    GROUP BY 1,2,3 HAVING sum(l."debitRial"-l."creditRial")>1000000
    ORDER BY 4,1 LIMIT 1`)).rows;
  assert.ok(tenant, 'Seed a fresh demo database');
  const ledger = async () => (await db.query(`
    SELECT (SELECT count(*) FROM "Payment") AS payments,count(*) AS lines,
      sum("debitRial") AS debit,sum("creditRial") AS credit FROM "JournalLine"`)).rows[0];
  const before = await ledger();
  console.log(tenant.due,before);
  const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  page.setDefaultTimeout(20000);
  await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const click = name=>page.getByRole('button',{name,exact:true}).click();
  async function shot(name){
    if (!process.env.SHOTS) return;
    await mkdir(process.env.SHOTS,{recursive:true});
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:process.env.SHOTS+'/'+name+'.png',fullPage:true,style:'nextjs-portal{display:none!important}'});
  }
  await page.goto(base+'/app');
  await page.fill('#phone',tenant.phone.replace(/^\+98/,'0'));
  await click('دریافت کد ورود');
  await page.fill('#code','123456');
  await click('ورود');
  await page.waitForURL(/\/app\/home/);
  const api = base+'/api/buildings/'+tenant.building;
  const wallet = api+'/services/wallet';
  async function read(response){
    const res = await response;
    assert.ok(res.ok(),String(res.status()));
    return res.json();
  }
  async function submit(name,status){
    const response = page.waitForResponse(r=>r.url()===wallet && r.request().method()==='POST');
    await click(name);
    const order = await read(response);
    assert.equal(order.status,status);
    return order.id;
  }
  async function check(cash,bonus,count,paid='0'){
    const w = await read(page.request.get(wallet));
    assert.deepEqual([w.cash,w.bonus,w.rows.length,w.paid[tenant.id]??'0'],[cash,bonus,count,paid]);
    const dues = await read(page.request.get(api+'/dues/mine'));
    assert.equal(dues.units.find(u=>u.id===tenant.id).owedRial,tenant.due);
    assert.deepEqual(await ledger(),before);
    console.log({cash,bonus,count,paid});
  }
  await page.goto(base+'/app/wallet');
  await check('0','0',0);
  for(const [status,label,cash,bonus,count] of [['FAILED','ناموفق','0','0',1],['SUCCESS','موفق','1000000','10000',2]]){
    await click('شارژ آزمایشی کیف پول');
    await page.fill('main input','100000');
    const orderId = await submit('ورود به شبیه‌ساز بانک','PENDING');
    assert.equal(await submit('آزمایش · '+label,status),orderId);
    await page.getByText('نتیجهٔ آزمایشی · '+label).first().waitFor();
    await check(cash,bonus,count);
    await shot(status);
    for(const outcome of ['SUCCESS','FAILED']){
      const replay = await read(page.request.post(wallet,{data:{orderId,outcome},headers:{'x-requested-with':'XMLHttpRequest'}}));
      assert.equal(replay.status,status);
    }
    await page.reload();
    await check(cash,bonus,count);
  }
  await click('تمرین پرداخت بدهی واحد');
  await page.fill('main input','50000');
  await submit('تأیید پرداخت آزمایشی','SUCCESS');
  await page.reload();
  await check('510000','0',3,'500000');
  await click('تمرین پرداخت بدهی واحد');
  const due = ((Number(tenant.due)-500000)/10).toLocaleString('fa-IR');
  await page.getByText(due).first().waitFor();
  await shot('PAY');
  console.log('PASS',due);
} finally {
  await browser.close();
  await db.end();
}
