// Runs against disposable CI PostgreSQL and locally built Next and Nest processes only.
import {spawn} from 'node:child_process';
import {randomBytes,scryptSync} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
if(!process.env.CI||new URL(process.env.DATABASE_URL).hostname!=='localhost')throw Error('Requires disposable local CI');
const {chromium}=createRequire(process.env.RUNNER_TEMP+'/ui/package.json')('playwright-core');
const user=randomBytes(16).toString('hex'),password=randomBytes(24).toString('hex');
const env={...process.env,PLATFORM_USER:user,PLATFORM_HASH:user+':'+scryptSync(password,user,32).toString('hex'),CORS_ORIGIN:'http://localhost:3002'};
const api=spawn('node',['dist/main.js'],{env,stdio:'inherit'});
const panel=spawn('pnpm',['--filter','panel','exec','next','start','-p','3002'],{env,stdio:'inherit'});
let browser;
try{
 for(const url of ['http://localhost:3001/api/health','http://localhost:3002/app/platform']){
   for(let i=0;i<60;i++){
     if(await fetch(url).then(r=>r.ok).catch(()=>false))break;
     if(i===59)throw Error('CI server unavailable '+url);
     await new Promise(resolve=>setTimeout(resolve,500));
   }
 }
 browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 page.setDefaultTimeout(12000);
 await page.goto('http://localhost:3002/app/platform');
 const button=name=>page.getByRole('button',{name,exact:true});
 await page.locator('[name=username]').fill(user);
 await page.locator('[name=password]').fill(password);
 await button('ورود به داشبورد').click();
 await button('نمای کلی').waitFor();
 for(const card of await page.locator('.stat > button[aria-pressed]').all()){
   await card.click();await page.locator('.plot').waitFor();await button('بستن نمودار').click();
 }
 console.log('Desk UI: login and chart toggles passed');
 await button('ساختمان‌ها').click();
 await page.locator('.tiles > button').filter({hasText:'Platform QA'}).first().click();
 await button('وضعیت مالی').click();
 await page.getByText('طلب از واحدها',{exact:false}).first().waitFor();
 await button('رویدادها').click();
 await page.getByText('ویرایش واحد',{exact:false}).first().waitFor();
 await button('عضویت').click();
 await page.locator('select[name=tier]').waitFor();
 await button('واحدها').click();
 const unit=page.locator('details').filter({hasText:'واحد 201'}).first();
 await unit.locator('summary').click();
 await unit.locator('input[name=areaM2]').fill('۱۲۱٫۵');
 page.once('dialog',d=>d.accept());
 await unit.getByText('ذخیره مشخصات').click();
 await page.getByText('تغییر ثبت شد',{exact:false}).waitFor();
 await page.setViewportSize({width:390,height:844});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 await button('خروج امن').click();
 await button('ورود به داشبورد').waitFor();
 assert.deepEqual(errors,[]);
 console.log('Desk UI: finance, timeline, membership, Persian edit, mobile width and logout passed');
}finally{await browser?.close();panel.kill();api.kill()}
