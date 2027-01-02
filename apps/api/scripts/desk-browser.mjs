import {landingChecks} from './landing-browser.mjs';
// Runs against disposable CI PostgreSQL and locally built Next and Nest processes only.
import pg from 'pg';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes,scryptSync,createHmac,randomUUID} from 'node:crypto';
import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
if(!process.env.CI||new URL(process.env.DATABASE_URL).hostname!=='localhost')throw Error('Requires disposable local CI');
const {chromium}=createRequire(process.env.RUNNER_TEMP+'/ui/package.json')('playwright-core');
const user=randomBytes(16).toString('hex'),password=randomBytes(24).toString('hex');
const env={...process.env,JWT_SECRET:process.env.JWT_SECRET||randomBytes(32).toString("hex"),LEAD_OTP_SECRET:randomBytes(32).toString("hex"),FINANCE_V2:'true',PLATFORM_ANALYTICS:'true',DEMO_MODE:'true',OTP_DEV_CODE:String(100000+Math.floor(Math.random()*900000)),OTP_IP_MAX_PER_15MIN:'100',PLATFORM_USER:user,PLATFORM_HASH:user+':'+scryptSync(password,user,32).toString('hex'),CORS_ORIGIN:'http://localhost:3002'};
for(const script of ['prisma/seed.ts','prisma/seed-samples.ts'])execFileSync('pnpm',['exec','tsx',script],{stdio:'inherit',env});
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
 await landingChecks(browser);
 // Seed a challenge only in disposable CI Postgres. No phone gateway is involved.
 const leadFixture=new pg.Client({connectionString:env.DATABASE_URL});
 await leadFixture.connect();
 const challenge=randomUUID();
 const code=String(100000+Math.floor(Math.random()*900000));
 const digest=createHmac('sha256',env.LEAD_OTP_SECRET).update(challenge+code).digest('hex');
 try{
   await leadFixture.query('INSERT INTO "LeadChallenge" ("id","phone","network","digest") VALUES ($1,$2,$3,$4)',[challenge,'+989121234567','CI',digest]);
 }finally{await leadFixture.end()}
 const requestCall=()=>fetch('http://localhost:3001/api/leads/callback',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone:'۰۹۱۲۱۲۳۴۵۶۷',name:'رویال آزمایشی',units:64,area:'',consent:true})});
 assert.equal((await requestCall()).status,201);
 assert.equal((await requestCall()).status,201);
 const callbacks=new pg.Client({connectionString:env.DATABASE_URL});
 await callbacks.connect();
 try{
   const stored=await callbacks.query('SELECT verified FROM "SiteLead" WHERE name=$1',['رویال آزمایشی']);
   assert.deepEqual(stored.rows,[{verified:false}]);
 }finally{await callbacks.end()}
 console.log('Callback accepted once and marked unverified');
 const sendLead=()=>fetch('http://localhost:3001/api/leads',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone:'۰۹۱۲۱۲۳۴۵۶۷',code,challenge,name:'رویال آزمایشی',units:64,area:'',consent:true})});
 const leadResult=await sendLead();
 assert.equal(leadResult.status,201);
 assert.match((await leadResult.json()).tracking,/^[A-F0-9]{8}$/);
 assert.equal((await sendLead()).status,400);
 assert.equal((await fetch('http://localhost:3001/api/platform/leads',{headers:{'x-orosi-platform':'1'}})).status,401);
 console.log('Lead saved, replay and unauthenticated inbox request rejected');
 // Verify the rendered glyphs in Chromium, including all four sign-in tiles.
 const typography=await browser.newPage();
 await typography.goto('http://localhost:3002/app/');
 await typography.locator('.door b').first().waitFor();
 const cdp=await typography.context().newCDPSession(typography);
 await cdp.send('DOM.enable');
 await cdp.send('CSS.enable');
 for(const width of [320,360,390,768,1440]){
   await typography.setViewportSize({width,height:844});
   await typography.evaluate(()=>document.fonts.ready.then(()=>true));
   const {root}=await cdp.send('DOM.getDocument');
   const {nodeIds}=await cdp.send('DOM.querySelectorAll',{nodeId:root.nodeId,selector:'.door b'});
   assert.equal(nodeIds.length,4);
   for(const nodeId of nodeIds){
     const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
     assert(fonts.some(f=>f.isCustomFont&&/Vazir/i.test(f.familyName)&&f.glyphCount>0),JSON.stringify(fonts));
   }
   console.log('Layout',width,await typography.evaluate(()=>[document.documentElement.scrollWidth,...Array.from(document.querySelectorAll('.door'),d=>{const a=d.querySelector('b').getBoundingClientRect(),b=d.querySelector('small').getBoundingClientRect(),c=d.getBoundingClientRect();return [b.top-a.bottom,a.left-c.left,c.right-a.right,c.bottom-b.bottom]})]));
   assert(await typography.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.door')].every(d=>{
     const title=d.querySelector('b'),a=title.getBoundingClientRect(),b=d.querySelector('small').getBoundingClientRect(),c=d.getBoundingClientRect();
     return a.bottom<=b.top+0.5&&a.left>=c.left&&a.right<=c.right&&b.bottom<=c.bottom&&getComputedStyle(title).fontWeight==='700';
   })), 'Sign-in typography at '+width);
   console.log('Vazir four doors passed',width);
 }
 // Check each motion layer and the OS preference on the actual controls.
 await typography.emulateMedia({reducedMotion:'no-preference'});
 const motionState=()=>typography.evaluate(()=>{
   const style=(sel,pseudo)=>getComputedStyle(document.querySelector(sel),pseudo);
   return [style('.window-intro','::after').animationName,style('.door').animationName,
     style('.door[aria-selected=true]','::before').animationName];
 });
 assert.deepEqual(await motionState(),['orosi-light','orosi-enter','orosi-confirm']);
 await typography.locator('.door').nth(1).click();
 assert.equal(await typography.locator('.door').nth(1).getAttribute('aria-selected'),'true');
 await typography.emulateMedia({reducedMotion:'reduce'});
 assert.deepEqual(await motionState(),['none','none','none']);
 await typography.locator('.door').first().click();
 assert.equal(await typography.locator('.door').first().getAttribute('aria-selected'),'true');
 await typography.emulateMedia({reducedMotion:'no-preference'});
 console.log('Three motion layers and reduced motion passed');
 await typography.locator('#phone').fill('۰۹۱۲۳۴۵۶۷۸۹');
 assert(await typography.locator('button[type=submit]').isEnabled());
 await typography.locator('#phone').fill('12345678901');
 assert(await typography.locator('button[type=submit]').isDisabled());
 await typography.locator('.theme-switch').click();
 await typography.reload();
 await typography.locator('body[data-theme=day] .door').first().waitFor();
 assert(await typography.evaluate(async()=>{const img=new Image();img.src='/app/window.webp';await img.decode();return img.naturalWidth>0}));
 await typography.close();
 const db=new pg.Client({connectionString:process.env.DATABASE_URL});
 await db.connect();
 const {rows}=await db.query(`SELECT b.id,b.slug,u.phone,array_agg(DISTINCT m.role::text) as roles FROM "Membership" m JOIN "Building" b ON b.id=m."buildingId" JOIN "User" u ON u.id=m."userId" WHERE b.slug LIKE 'demo-%' OR b.slug='example-tower' GROUP BY b.id,u.phone ORDER BY b.slug,count(*)`);
 const fixture=await db.query(`INSERT INTO "Visit" ("id","buildingId","unitId","name","status","createdById","askedAt","answeredAt","answer","answerNote","answeredBy")
 SELECT 'ci-journey',b.id,m."unitId",'CI private guest','TURNED_AWAY',m."userId",now(),now(),'DECLINE','لطفاً مهمان وارد نشود',m."userId"
 FROM "Membership" m JOIN "Building" b ON b.id=m."buildingId" WHERE b.slug='demo-emarat-almas' AND m."unitId" IS NOT NULL LIMIT 1 RETURNING "unitId"`);
 assert.equal(fixture.rowCount,1);
 await db.end();
 const sessions=new Map();
 const tested=new Set(),problems=[];
 let count=0;
 for(const row of rows){
   const uncovered=row.roles.filter(role=>!tested.has(row.id+role));
   if(!uncovered.length)continue;
   const session=sessions.get(row.phone)??await browser.newContext({baseURL:'http://localhost:3001/api/'});
   const req=session.request;
   try{
     const check=async(path,allowed=true)=>{
       const res=await req.get(path);
       if(allowed?!res.ok():![401,403].includes(res.status()))problems.push([row.slug,row.roles,path.split('/').slice(2).join('/'),res.status(),allowed]);
       count++;
     };
     const phone=row.phone;
     if(!sessions.has(phone)){
     const begin=await req.post('auth/otp/request',{data:{phone}});
     if(!begin.ok())throw Error('OTP request '+begin.status());
     const verify=await req.post('auth/otp/verify',{data:{phone,code:env.OTP_DEV_CODE}});
     if(!verify.ok())throw Error('OTP confirmation '+verify.status());
     sessions.set(phone,session);
     }
     const permit=(...rs)=>row.roles.some(x=>x==='ADMIN'||rs.includes(x));
     const root='buildings/'+row.id;
     await check('auth/me');
     for(const suffix of ['/services/tickets','/services/party','/services/wallet','','/periods','/inbox','/inbox/count','/requests'])await check(root+suffix);
     for(const suffix of ['/units','/lights','/dues/debtors'])await check(root+suffix,permit('MANAGER','ACCOUNTANT','BOARD'));
     await check(root+'/lobby/desk',permit('LOBBY','STAFF','MANAGER','BOARD'));
     await check(root+'/requests/stats',permit('MANAGER','BOARD','STAFF','TECHNICIAN','ACCOUNTANT'));
     for(const suffix of ['/facilities','/polls','/contracts','/expenses','/funds','/ledger'])await check(root+suffix);
     for(const suffix of ['/keys/desk','/renovations'])await check(root+suffix,permit('LOBBY','STAFF','MANAGER','BOARD'));
     await check(root+'/contracts/summary',permit('MANAGER','ACCOUNTANT','BOARD'));
     await check(root+'/payments',permit('MANAGER','ACCOUNTANT'));
     await check(root+'/imports',permit('MANAGER'));
     await check('platform/overview',false);
     await check(root+'/dues/finance',permit('MANAGER','ACCOUNTANT','BOARD'));
     const comparison=await req.post(root+'/dues/compare',{data:{rows:[{reference:'',rial:'150'}]}});
     assert.equal(comparison.status(),permit('MANAGER','ACCOUNTANT')?201:403);
     count++;
     if(row.roles.some(role=>['OWNER','TENANT','PROXY'].includes(role))){
       const mine=await (await req.get(root+'/dues/mine')).json();
       assert(mine.units.length);
       for(const entry of [...mine.ledger,...mine.bills])assert(mine.units.some(u=>u.id===entry.unitId));
       for(const u of mine.units)assert.equal(mine.ledger.filter(l=>l.unitId===u.id).reduce((n,l)=>n+BigInt(l.debitRial)-BigInt(l.creditRial),0n),BigInt(u.owedRial));
       assert(!JSON.stringify(mine.ledger).includes('bankReference'));
       if(row.roles.includes('OWNER')&&mine.bills.length){
         if(row.slug==='demo-emarat-almas'){
           const resident=await session.newPage();
           await resident.setViewportSize({width:390,height:844});
           await resident.goto('http://localhost:3002/app/dues');
           await resident.getByText('اعتراض به صورت‌حساب',{exact:true}).click({timeout:12000});
           await resident.locator('textarea[name=body]').fill('درخواست بررسی ریز مبالغ در آزمون');
           await resident.getByRole('button',{name:'ثبت اعتراض',exact:true}).click();
           await resident.locator('output').filter({hasText:'شماره پیگیری'}).waitFor({timeout:10000});
           console.log('Resident mobile objection receipt passed');
           await resident.close();
         }
         const bill=mine.bills[0];
         const response=await req.post(root+'/requests',{data:{kind:'OTHER',category:'other',scope:'UNIT',unitId:bill.unitId,title:'اعتراض مالی آزمایشی',body:'شناسه صورت‌حساب '+bill.id}});
         assert(response.ok(),'objection '+response.status());
         const {request}=await response.json();
         assert(request.number&&request.dueAt);
         console.log('Resident account verified and objection tracked',row.slug);
       }
     }

     uncovered.forEach(role=>tested.add(row.id+role));
   }catch(e){problems.push([row.slug,row.roles,e.message.slice(0,70)])}
 }
 // Exercise real account pages with the same isolated browser sessions used above.
 for(const role of ['TENANT','ACCOUNTANT','TECHNICIAN','MANAGER']){
   const row=rows.find(x=>x.slug===(role==='TECHNICIAN'||role==='TENANT'?'demo-emarat-almas':'example-tower')&&x.roles.includes(role)&&sessions.has(x.phone));
   assert(row,role+' session missing');
   const page=await sessions.get(row.phone).newPage();
   page.setDefaultTimeout(12000);
   await page.setViewportSize({width:390,height:844});
   const go=path=>page.goto('http://localhost:3002/app/'+path);
   async function retrySection(view, suffix, message) {
     const pattern='**/buildings/*/'+suffix;
     await page.route(pattern, route=>route.fulfill({status:503,json:{message:'test'}}),{times:1});
     await go(view);
     const alert=page.getByRole('alert').filter({hasText:message});
     await alert.waitFor();
     const response=page.waitForResponse(r=>r.url().endsWith('/'+suffix)&&r.ok());
     await alert.locator('..').getByRole('button',{name:'تلاش دوباره'}).click();
     await response;
     await alert.waitFor({state:'hidden'});
   }
   if(role==='TENANT'){
     await retrySection('home','polls','دریافت نظرسنجی‌ها');
     await go('requests/new');
     const title=page.getByPlaceholder('مثلاً: شیر آب آشپزخانه چکه می‌کند');
     await title.fill('آزمون متن پیش‌نویس');
     await page.getByRole('link',{name:'خانه',exact:true}).click();
     await page.getByText('حساب امروز واحد',{exact:false}).waitFor();
     await page.getByRole('button',{name:'خروج از حساب',exact:true}).waitFor();
     await page.goBack();
     await page.getByText('پاک کردن متن',{exact:true}).waitFor();
     assert.equal(await title.inputValue(),'آزمون متن پیش‌نویس');
     await page.getByText('پاک کردن متن',{exact:true}).click();
     assert.equal(await title.inputValue(),'');
   } else if(role==='ACCOUNTANT'){
     await retrySection('console','charges/checklist','دریافت کارهای امروز');
     await go('console/payments');
     await go('console/close');
     await page.getByText('کنترل پیش از بستن · کل ساختمان',{exact:true}).waitFor();
     await go('console/payments');
     await page.locator('#unit-search').fill('۱۲۰۴');
     await page.locator('#unit option').filter({hasText:'بدون بدهی'}).waitFor({state:'attached'});
     assert.equal(await page.locator('#unit option').count(),2);
     await page.locator('#unit').selectOption({index:1});
     await page.getByText('این واحد بدهی ندارد.',{exact:false}).waitFor();
   } else if(role==='TECHNICIAN'){
     await go('console/requests');
     await page.getByRole('button',{name:'کارهای من',exact:true,pressed:true}).waitFor();
   } else {
     await go('console/charges');
     await page.locator('#op').fill('۶۴۰۰۰۰۰۰');
     await page.locator('#due').fill('۳۲');
     assert(await page.getByRole('button',{name:'بررسی و صدور'}).isDisabled());
     await page.locator('#due').fill('۱۵');
     await page.getByRole('button',{name:'بررسی و صدور'}).click();
     await page.getByText('جمع پیش‌نمایش',{exact:false}).waitFor();
     await page.getByLabel('روش تقسیم هزینه‌های جاری').selectOption('mixed');
     await page.getByLabel('تعداد مشترک برای همهٔ نتایج جست‌وجو').fill('۳');
     await page.getByRole('button',{name:/اعمال به/}).click();
     await page.getByText('سهم مالک و مستأجر طبق توافق').click();
     await page.getByLabel('درصد مالک از جاری').fill('۳۰');
     await page.getByRole('button',{name:'بررسی و صدور'}).click();
     await page.getByText('جمع پیش‌نمایش',{exact:false}).waitFor();
     await page.locator('summary').filter({hasText:'واحد ۱۲۰۴'}).first().click();
     await page.locator('details[open] > p').filter({hasText:'جاری · مالک'}).first().waitFor();
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     await page.locator('#due').fill('۳۲');
     assert.equal(await page.getByRole('button',{name:'صدور شارژ',exact:true}).count(),0);
   }
   await page.evaluate(()=>document.fonts.ready.then(()=>true));
   const titles=await page.evaluate(()=>[...document.querySelectorAll('.topbar .tt b,.cardh,.eyebrow b,.poll-q,.req-k,.space .glyph')].map(el=>{
     const css=getComputedStyle(el);
     return css.fontFamily.includes(css.getPropertyValue('--font-vazir').trim().replaceAll("'","").replaceAll('"','').split(',')[0]) && css.fontWeight==='700';
   }));
   assert(titles.length>0&&titles.every(Boolean),'Heading regression '+role+JSON.stringify(titles));
   if(role==='TENANT'){
     await page.getByRole('link',{name:'خانه',exact:true}).click();
     await page.locator('.identity').click();
     await page.waitForURL(/\/profile\/?$/);
   }else await page.goto('http://localhost:3002/app/profile');
   await page.locator('.metric .theme-switch').waitFor();
   await page.locator('.metric .theme-switch').click();
   await page.locator('body[data-theme=day] .metric').first().waitFor();
   assert(await page.locator('main select').first().inputValue());
   assert(await page.evaluate(()=>getComputedStyle(document.body).colorScheme==='light'));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await go('support');
   await page.getByRole('button',{name:'تیکت جدید'}).click();
   assert(await page.locator('select[name=destination] option[value=PLATFORM]').count());
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(role==='TENANT'){
     for(let i=0;i<4;i++){
       await go('profile');
       const choice=page.locator('.sizeRow button').nth(i);
       await choice.click();
       await page.waitForFunction(n=>document.documentElement.style.fontSize===n,['100%','112%','125%','140%'][i]);
       for(const view of ['profile','help','home','wallet','dues','notifications','changes','inbox']){
         if(view==='help'){await page.locator('.topbar .help:not(.bell)').click();await page.waitForURL(/\/help\/?$/)}
         if(view==='home'){await go('home');await page.getByRole('link',{name:'مانده و ثبت رسید',exact:true}).waitFor();assert.equal(await page.locator('.walletLine').count(),0);await page.getByText('حساب امروز واحد',{exact:false}).waitFor()}
         if(!['profile','help','home'].includes(view)){await go(view);await page.locator('header.topbar').waitFor()}
         await page.evaluate(()=>document.fonts.ready.then(()=>true));
         for(const width of [320,360,390,768,1440]){
           await page.setViewportSize({width,height:800});
           const bad=await page.evaluate(()=>{
             const boxes=[...document.querySelectorAll('.topbar .help,.topbar .identity,.topbar .back,.topbar .bell,.topbar .tt b,.topbar .infoTip')].map(x=>x.getBoundingClientRect()).filter(x=>x.width);
             return document.documentElement.scrollWidth>innerWidth||boxes.some((a,i)=>a.left<0||a.right>innerWidth||boxes.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));
           });
           assert.equal(bad,false,view+' size '+i+' width '+width);
         }
         if(view==='help'){await page.getByText('آموزش پرداخت با کیف پول تمرینی',{exact:true}).waitFor();await page.locator('.topbar .back').click();await page.waitForURL(/\/profile\/?$/)}
       }
     }
     console.log('160 layout checks and help returns passed');
     await page.setViewportSize({width:360,height:800});
     await go('wallet');
     await page.getByRole('button',{name:'شارژ آزمایشی کیف پول'}).click();
     await page.locator('main input').fill('۱۰۰۰۰');
     await page.getByRole('button',{name:'ورود به شبیه‌ساز بانک'}).click();
     await page.getByRole('button',{name:'آزمایش · ناموفق',exact:true}).click();
     await page.getByText(/نتیجهٔ آزمایشی · ناموفق/).waitFor();
     await go('dues');
     await page.getByRole('button',{name:/واریز کرده‌ام/}).click();
     await page.locator('#amt').fill('۱۰۰۰۰');
     await page.locator('#ref').fill('123456');
     await page.getByRole('button',{name:'بازبینی',exact:true}).click();
     await page.getByRole('button',{name:'اصلاح اطلاعات'}).waitFor();
   }
   if(role==='ACCOUNTANT'){
    await go('notify');
    await page.locator('main input[type=checkbox]').first().check();
    await page.getByRole('button',{name:'بازبینی قبل از ارسال'}).click();
    await page.getByRole('button',{name:'ویرایش گیرندگان'}).waitFor();
   }
   console.log('Mobile regression passed',role,titles.length);
   await page.close();
 }
 const lobbyRole=rows.find(x=>x.roles.includes('LOBBY')&&sessions.has(x.phone));
 assert(lobbyRole);
 const deskMobile=await sessions.get(lobbyRole.phone).newPage();
 await deskMobile.setViewportSize({width:360,height:800});
 await deskMobile.goto('http://localhost:3002/app/lobby');
 await deskMobile.getByRole('button',{name:'مرسوله رسید',exact:true}).click({timeout:12000});
 await deskMobile.locator('#pd').fill('پاکت آزمایشی',{timeout:12000});
 await deskMobile.locator('#ps').fill('A3');
 assert(await deskMobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await deskMobile.close();
 console.log('Lobby mobile package form passed');
 let tenant,unitId;
 for(const x of rows.filter(x=>sessions.has(x.phone)&&x.roles.some(r=>['OWNER','TENANT','PROXY'].includes(r)))){
  const balances=await (await sessions.get(x.phone).request.get('buildings/'+x.id+'/dues/mine')).json();
  const debtor=balances.units.find(u=>BigInt(u.owedRial)>20000n);
  if(debtor){tenant=x;unitId=debtor.id;break}
 }
 assert(tenant&&unitId,'An indebted fixture is required for wallet checks');
 const member=sessions.get(tenant.phone).request;
 const srv='buildings/'+tenant.id+'/services/';
 const read=async r=>{const res=await r;assert(res.ok(),res.url()+' '+res.status()+' '+(res.ok()?'':(await res.text()).slice(0,150)));return res.json()};
 const submit=(p,data)=>read(member.post(srv+p,{data}));
 const topup={amount:'1000000',unitId,kind:'TOPUP',clientKey:randomBytes(12).toString('hex')};
 const [first,again]=await Promise.all([submit('wallet',topup),submit('wallet',topup)]);
 assert.equal(first.id,again.id);
 const result=outcome=>submit('wallet',{orderId:first.id,outcome});
 assert.equal((await result('PENDING')).status,'PENDING');
 assert.equal((await read(member.get(srv+'wallet'))).cash,'0');
 await Promise.all([result('SUCCESS'),result('SUCCESS')]);
 assert.equal((await result('FAILED')).status,'SUCCESS');
 for(const outcome of ['FAILED','CANCELLED']){
  const order=await submit('wallet',{...topup,clientKey:randomBytes(12).toString('hex')});
  assert.equal((await submit('wallet',{orderId:order.id,outcome})).status,outcome);
  assert.equal((await submit('wallet',{orderId:order.id,outcome:'SUCCESS'})).status,outcome);
 }
 const bal=await read(member.get(srv+'wallet'));
 assert.deepEqual(await read(member.get(srv+'wallet/summary')),{cash:bal.cash,bonus:bal.bonus});
 assert.equal(bal.cash,'1000000');assert.equal(bal.bonus,'10000');
 assert.equal((await member.post(srv+'wallet',{data:{...topup,amount:'2000000'}})).status(),400);
 const payments=await read(member.get('buildings/'+tenant.id+'/dues/mine'));
 const owed=payments.units.find(u=>u.id===unitId).owedRial;
 const debit={...topup,kind:'PAY',clientKey:randomBytes(12).toString('hex'),amount:'99999999999'};
 assert.equal((await member.post(srv+'wallet',{data:debit})).status(),400);
 assert(BigInt(owed)>20000n);{
   debit.amount='20000';
   await Promise.all([submit('wallet',debit),submit('wallet',debit)]);
   const after=await read(member.get(srv+'wallet'));
   assert.equal(after.cash,'990000');assert.equal(after.paid[unitId],'20000');
   const actual=await read(member.get('buildings/'+tenant.id+'/dues/mine'));
   assert.equal(actual.units.find(u=>u.id===unitId).owedRial,owed);
   console.log('Wallet debit and unchanged real ledger passed');
 }
 const start=Date.now();
 await Promise.all(Array.from({length:24},()=>read(member.get(srv+'tickets'))));
 console.log('24 concurrent member inbox reads (ms)',Date.now()-start);
 const party={name:'نمونه',sector:'BUSINESS',party:'COMPANY',representative:'نماینده',nationalId:'۱۲۳۴۵۶۷۸۹۰۱',unitId};
 assert.equal((await submit('party',party)).nationalId,'12345678901');
 assert.equal((await member.post(srv+'party',{data:{...party,unitId:'unknown'}})).status(),403);
 const lead={...party,count:8,company:'شرکت نمونه',phone:'09123456789',consent:true};
 const entry=()=>read(member.post('service-interest',{data:lead}));
 assert.equal((await entry()).code,(await entry()).code);
 assert.equal((await member.get('platform/services')).status(),401);
 const scopedTicket=await submit('tickets',{destination:'PLATFORM',subject:'پیگیری نمونه',body:'پیام آزمایشی'});
 const other=rows.find(x=>x.id===tenant.id&&x.phone!==tenant.phone&&sessions.has(x.phone));
 assert.equal((await sessions.get(other.phone).request.get(srv+'tickets/'+scopedTicket.id)).status(),403);
 const acc=rows.find(x=>x.roles.includes('ACCOUNTANT')&&sessions.has(x.phone));
 const accountant=sessions.get(acc.phone).request,accRoot='buildings/'+acc.id+'/services/';
 const people=(await read(accountant.get(accRoot+'audience'))).units.flatMap(u=>u.people);
 assert(people.length);
 const payload={template:'check',people:[people[0].id,people[0].id]};
 assert.equal((await read(accountant.post(accRoot+'notify',{data:payload}))).count,1);
 assert.equal((await accountant.post(accRoot+'notify',{data:payload})).status(),429);
 console.log('Orosi scoped services passed');
 {
 const applicant=rows.find(x=>x.roles.includes('TENANT')&&sessions.has(x.phone)&&rows.some(m=>m.id===x.id&&m.roles.includes('MANAGER')&&sessions.has(m.phone)&&m.phone!==x.phone));
 assert(applicant);
 const user=sessions.get(applicant.phone).request,manager=sessions.get(rows.find(m=>m.id===applicant.id&&m.roles.includes('MANAGER')&&sessions.has(m.phone)&&m.phone!==applicant.phone).phone).request;
 const rootChange='buildings/'+applicant.id+'/changes';
 const meChange=await read(user.get('auth/me'));
 const memberId=meChange.memberships.find(m=>m.building.id===applicant.id&&m.role==='TENANT').id;
 const submit=async proposed=>read(user.post(rootChange,{data:{memberId,kind:'NAME',proposed}}));
 for(const approve of [false,true]){
   const {id}=await submit(approve?'تست دوم':'تست اول');
   assert((await read(manager.get(rootChange+'/queue'))).some(x=>x.id===id));
   assert(!(await user.post(rootChange+'/review',{data:{id,approve}})).ok());
   assert((await manager.post(rootChange+'/review',{data:{id,approve,note:'بررسی شد'}})).ok());
   assert.equal((await read(user.get(rootChange))).find(x=>x.id===id).status,approve?'APPLIED':'REJECTED');
   assert(!(await manager.post(rootChange+'/review',{data:{id,approve:true}})).ok());
 }
 const add=async(kind,proposed)=>read(user.post(rootChange,{data:{kind,proposed,memberId}}));
 const phoneChange=await add('PHONE','09999987654');
 const verifyPhone=()=>user.post(rootChange+'/phone',{data:{id:phoneChange.id,code:'100000'}});
 assert.equal((await verifyPhone()).status(),403);
 await read(manager.post(rootChange+'/review',{data:{id:phoneChange.id,approve:true}}));
 assert.equal((await read(user.get(rootChange))).find(x=>x.id===phoneChange.id).status,'VERIFY');
 assert.equal((await verifyPhone()).status(),400);
 assert.equal((await read(user.get('auth/me'))).phone,meChange.phone);
 await read(user.post(rootChange+'/cancel',{data:{id:phoneChange.id}}));
 assert.equal((await verifyPhone()).status(),403);
 assert.equal((await user.post(rootChange,{data:{kind:'ROLE',memberId,proposed:'ADMIN'}})).status(),400);
 const replacementRole=['OWNER','PROXY'].find(role=>!meChange.memberships.some(m=>m.building.id===applicant.id&&m.role===role));
 assert(replacementRole);
 for(const proposed of [replacementRole,'TENANT']){
 const change=await add('ROLE',proposed);
 await read(manager.post(rootChange+'/review',{data:{id:change.id,approve:true}}));
 assert.equal((await read(user.get('auth/me'))).memberships.find(m=>m.id===memberId).role,proposed);
 }
 console.log('Profile review passed');}
 for(const session of sessions.values()){
   const req=session.request;
   assert((await req.post('auth/logout')).ok());
   assert.equal((await req.get('auth/me')).status(),401);
   count++;
   await session.close();
 }
 console.log('Desk UI: seeded building-role pairs',tested.size,'endpoint assertions',count,'differences',JSON.stringify(problems.slice(0,20)));
 const expected=new Set(rows.flatMap(r=>r.roles.map(role=>r.id+role))).size;
 assert.equal(new Set(rows.map(r=>r.id)).size,5);
 
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const errors=[];
 page.on('pageerror',err=>{errors.push(err.message);console.log('UI failure',err.message.slice(0,125))});
 page.setDefaultTimeout(12000);
 await page.goto('http://localhost:3002/app/platform');
 const button=name=>page.getByRole('button',{name,exact:true});
 await page.locator('[name=username]').fill(user);
 await page.locator('[name=password]').fill(password);
 await button('ورود به داشبورد').click();
 await button('نمای کلی').waitFor();
 const inbox=page.locator('#site-inbox');
 await page.evaluate(()=>document.fonts.ready.then(()=>true));
 const fontSession=await page.context().newCDPSession(page);
 await fontSession.send('DOM.enable');await fontSession.send('CSS.enable');
 const rootDesk=await fontSession.send('DOM.getDocument');
 for(const selector of ['#site-inbox h2','aside .groupLabel','main.desk h1']){
   const {nodeId}=await fontSession.send('DOM.querySelector',{nodeId:rootDesk.root.nodeId,selector});
   const {fonts}=await fontSession.send('CSS.getPlatformFontsForNode',{nodeId});
   assert(fonts.some(f=>f.isCustomFont&&/Vazir/i.test(f.familyName)&&f.glyphCount>0),JSON.stringify(fonts));
 }
 await fontSession.detach();
 assert.equal(await page.locator('.shareDial').count(),3);
 await button('پیگیری و عملیات').click();
 assert.equal(await button('درخواست‌های سایت').count(),0);
 await button('پیگیری و عملیات').click();
 await button('درخواست‌های سایت').click();

 await inbox.getByText(/رویال آزمایشی/).waitFor();
 await inbox.getByText('شماره تأییدشده',{exact:true}).waitFor();
 page.once('dialog',dialog=>dialog.accept());
 await inbox.getByRole('button',{name:'پایان پیگیری'}).click();
 await inbox.getByText(/رویال آزمایشی/).waitFor({state:'detached'});

 console.log('Platform inbox follow-up passed');
 await page.locator('summary').filter({hasText:'مدیریت خدمات'}).click();
 await page.getByRole('button',{name:/درخواست خدمات/}).first().click();
 await page.locator('summary').filter({hasText:'نمونه'}).first().waitFor();
 await page.getByRole('button',{name:/تیکت‌های پشتیبانی/}).first().click();
 await page.getByRole('button',{name:/پیگیری نمونه/}).click();
 await page.locator('.hub textarea').fill('پاسخ تیم');
 await button('ارسال پاسخ').click();
 await page.getByRole('button',{name:/پاسخ داده شد.*پیگیری نمونه/}).waitFor();
 await page.getByRole('button',{name:/تیکت‌های پشتیبانی/}).first().click();
 const checkQueues=async()=>{
   const buttons=page.locator('.summaryBand button,.overviewRatios button.ratio');
   assert.equal(await buttons.count(),5);
   for(const b of await buttons.all()){
     await b.click();await page.locator('.drill').waitFor();
     const report=page.locator('.drill');
     await report.getByRole('heading').waitFor();
     if(await report.locator('tbody').count()){
       assert.equal(await report.locator('thead th').count(),4);
       await report.getByRole('searchbox').fill('ZZ-NO-SUCH-RESULT-999');
       assert.equal(await report.locator('tbody').count(),0);
       await report.getByText('پاک کردن فیلتر').click();
       await report.getByRole('combobox').selectOption({index:1});
       assert(await report.locator('tbody').count()>0);
     }
     await b.click();assert.equal(await page.locator('.drill').count(),0);
   }
 };
 await checkQueues();
 const paymentQueue=page.locator('.summaryBand button').first();
 await paymentQueue.click();
 const payment=page.locator('.drill tbody').first();
 if(await payment.count()){
   await payment.locator('button[aria-expanded]').click();
   const memo='CI verification '+randomBytes(4).toString('hex');
   page.once('dialog',async prompt=>{
     page.once('dialog',confirm=>confirm.accept());
     await prompt.accept(memo);
   });
   await payment.getByText('ویرایش توضیحات پرداخت').click();
   await page.locator('.drill').getByText(memo,{exact:false}).waitFor({state:'attached'});
   console.log('Confirmed payment memo persisted in CI');
 }
 await paymentQueue.click();
 for(const fold of await page.locator('.metricGroup > summary').all())await fold.click();
 for(const card of await page.locator('.stat > button[aria-pressed]').all()){
   console.log('Desk UI: chart',await card.innerText());await card.click();await page.locator('.plot').waitFor();await page.locator('.plot .series button').last().click();await page.locator('.plot .drill').waitFor();await button('بستن نمودار').click();
 }
 console.log('Desk UI: login and chart toggles passed');
 assert.equal(await page.locator('.stat > button[aria-pressed]').count(),10);
 await button('نقشه ساختمان‌ها').click();
 const pins=page.locator('.atlas .pin');
 await pins.first().waitFor();
 assert.equal(await pins.count(),5);
 await button('بزرگ‌نمایی').click();
 await page.locator('.geoLayer[style*="200%"]').waitFor();
 await pins.first().click();
 await button('ثبت موقعیت').click();
 await page.locator('.places input[list]').fill('شیراز');
 page.once('dialog',d=>d.accept());
 await button('ثبت روی نقشه').click();
 await page.getByText('موقعیت ثبت شد',{exact:true}).waitFor();
 await button('ورود به ساختمان').click();
 await page.locator('.full .storey button').first().waitFor();
 console.log('Iran pins, zoom, city save and navigation passed');
 await button('نبض ارسی').click();
 await page.locator('.trace').first().waitFor();
 await button('نمای ساختمان‌ها').click();
 await page.locator('.floor button').first().waitFor();
 await button('بدون بدهی در سررسید').click();
 await button('همه واحدها').click();
 await page.locator('.floor button').first().click();
 await page.locator('.journeys').waitFor();
 console.log('Pulse floor drilldown passed');
 await button('ساختمان‌ها').click();
 const directory=page.locator('.buildingDirectory');
 const portrait=directory.locator('.buildingLink').filter({hasText:'الماس'});
 await portrait.waitFor();
 assert.equal(await directory.locator('.windows, .team, .billKeys, progress').count(),0);
 assert.equal(await portrait.locator('svg').count(),1);
 assert.deepEqual(await portrait.locator('.buildingNumbers span').allTextContents(),['۳ بلوک','۱۸ تا ۲۰ طبقه','۵۰۰ واحد']);
 await portrait.click();
 const leaders=page.locator('.buildingDesk .team .identity');
 const leader=leaders.first();
 await leader.scrollIntoViewIfNeeded();
 await leader.click();
 try {
   await page.locator('.buildingDesk .team .identity[aria-expanded=true]').waitFor();
   const callLink=page.locator('.buildingDesk .team a[href^="tel:"]').first();
   await callLink.waitFor();
   assert.match(await callLink.getAttribute('href'),/^tel:\+?\d{10,15}$/);
 } catch(error) {
   console.log('Profile state',await page.evaluate(()=>({
     expanded:document.querySelectorAll('.team [aria-expanded=true]').length,
     profiles:document.querySelectorAll('.dossier').length,
     links:document.querySelectorAll('.dossier a').length,
     buttons:document.querySelectorAll('.team .identity').length,
     selected:document.activeElement?.className
   })));
   throw error;
 }
 for(let i=1;i<await leaders.count();i++){
   await leaders.nth(i).click();
   await page.locator('.buildingDesk .team .dossier .memberCall').waitFor();
   assert.equal(await leaders.nth(i).getAttribute('aria-expanded'),'true');
 }
 console.log('All Almas leadership profiles opened');
 const windowUnit=page.locator('.windows button').first();
 const number=await windowUnit.innerText();
 await windowUnit.click();
 await page.locator('.unitFocus strong').first().waitFor();
 assert((await page.locator('.unitFocus').innerText()).includes(number.trim()));
 await button('همه ساختمان‌ها').click();
 console.log('Profile and unit window drilldown passed');
 await page.locator('.tiles .buildingLink').filter({hasText:'Platform QA'}).first().click();
 await checkQueues();
 await button('وضعیت مالی').click();
 await button('تراز آزمایشی، مطالبات و سناریوی نقدینگی').click();
 await page.getByText('سناریوی نقدینگی • ۳۰ روز آینده').click();
 await page.locator('input[type=range]').fill('90');
 await page.getByText('مانده فرضی',{exact:false}).first().waitFor();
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
 await button('همه ساختمان‌ها').click();
 await page.locator('.tiles .buildingLink').filter({hasText:'الماس'}).first().click();
 const large=page.locator('.elevation.full');
 await large.locator('.storey button').first().waitFor();
 const roleFilter=page.locator('.roleRail button').filter({hasText:'لابی'});
 await roleFilter.click();
 await page.locator('.buildingDesk .team .identity').first().click();
 await page.locator('.dossier').getByText('آخرین اقدامات این حساب در ساختمان').waitFor();
 page.once('dialog',d=>d.accept());
 await button('تعیین عنوان حراست').click();
 await page.locator('.roleRail button').filter({hasText:'حراست • ۱'}).waitFor();
 await large.locator('.billKeys button').filter({hasText:'پرداخت شده'}).click();
 await large.locator('.storey button:enabled').first().click();
 await page.locator('.unitBills details').first().waitFor();
 await page.locator('.unitBills summary').first().click();
 await button('نمای ساختمان').click();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 console.log('Mobile payment drilldown, building team and security designation passed');
 await button('مسیر فعالیت‌ها').click();
 const journeys=page.locator('.journeys');
 await journeys.locator('select[aria-label="محدوده فعالیت"]').selectOption(fixture.rows[0].unitId);
 const visit=journeys.locator('.journey').filter({hasText:'لطفاً مهمان وارد نشود'}).first();
 await visit.locator('summary').click();
 await visit.getByText('لطفاً مهمان وارد نشود').waitFor();
 assert((await visit.innerText()).includes('اجازه ورود ندهید'));
 assert(!(await visit.innerText()).includes('CI private guest'));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 console.log('Unit lobby decline timeline verified');
 await journeys.locator('select[aria-label="محدوده فعالیت"]').selectOption('');
 await journeys.locator('.channels button').filter({hasText:'رزرو'}).click();
 const space=journeys.getByLabel('فضای رزروشده');
 await space.selectOption({label:'سالن اجتماعات اصلی'});
 const titles=journeys.locator('.journey summary b');
 await titles.first().waitFor();
 assert((await titles.allTextContents()).every(t=>t==='رزرو سالن اجتماعات اصلی'));
 await journeys.locator('.reservationSlot').first().waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 console.log('Compact Almas portrait, precise facility and reservation time verified');
 await button('واحدها').click();
 const openCases=page.locator('.summaryBand button').nth(1);
 await openCases.click();
 const drill=page.locator('.drill');
 await drill.locator('input[type=search]').fill('اعتراض مالی آزمایشی');
 await drill.locator('tbody button[aria-expanded]').first().click();
 const action=drill.locator('form').first();
 await action.locator('[name=note]').fill('بررسی لغو پیگیری آزمایشی');
 let submissions=0;
 page.on('request',r=>{if(r.url().endsWith('/platform/support'))submissions++});
 const cancel=page.waitForEvent('dialog').then(d=>d.dismiss());
 await action.locator('button').click();await cancel;
 assert.equal(submissions,0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 await openCases.click();
 await button('رویدادها').click();
 await page.locator('input[placeholder="موضوع، شخص یا شماره واحد"]').fill('اعتراض مالی آزمایشی');
 await page.locator('select[aria-label="نوع رویداد"]').selectOption({label:'درخواست'});
 const ticket=page.locator('article.person').filter({hasText:'اعتراض مالی آزمایشی'}).filter({has:page.locator('summary')}).first();
 await ticket.locator('summary').click();
 await ticket.locator('input[name=note]').fill('رسیدگی آزمایشی مدیر سامانه');
 page.once('dialog',d=>d.accept());
 await ticket.getByText('ثبت و اطلاع‌رسانی').click();
 await page.getByText('تغییر ثبت شد',{exact:false}).first().waitFor();
 console.log('Platform support response passed');
 await button('واحدها').click();
 await page.locator('select[aria-label="مانده"]').selectOption('due');
 const unitDetails=page.locator('details').filter({has:page.getByText('پیش‌نمایش حساب ساکن',{exact:true})}).first();
 await unitDetails.locator('summary').first().click();
 await page.getByText('پیش‌نمایش حساب ساکن',{exact:true}).first().click();
 await page.locator('.residentPreview').getByText('ریز گردش واحد',{exact:false}).first().waitFor();
 await page.locator('.residentPreview').getByText('افزایش بدهی',{exact:true}).first().click();
 console.log('Read-only resident preview and filters passed');
 await page.getByText('ریز گردش مالی',{exact:true}).first().click();
 await page.locator('article.person').first().waitFor();
 assert.equal(await page.locator('select[aria-label="نوع رویداد"]').inputValue(),'گردش واحد');
 console.log('Desk UI: 500-unit mobile debt filter and ledger passed');
 await page.locator('aside').getByText('ارتباطات',{exact:true}).click();
 await page.locator('.channels button').filter({hasText:'لابی و خدمات'}).click();
 await page.locator('.person summary').first().click();
 const compose=page.locator('.compose').first();
 await compose.locator('select').first().selectOption('2');
 await compose.locator('textarea').fill('آزمون مقصد پیام');
 await compose.getByText('پیش‌نمایش پیامک').click();
 assert((await compose.innerText()).includes('/app/s/2'));
 await compose.getByText('اعلان و پوش').click();
 await compose.getByText('بازبینی پیام').click();
 await compose.getByText('بازگشت به ویرایش').click();
 await compose.getByText('بازبینی پیام').click();
 page.once('dialog',d=>d.accept());
 await compose.getByText('تأیید نهایی و ارسال').click();
 await compose.getByText('در صندوق ثبت شد',{exact:false}).waitFor();
 const redirect=await fetch('http://localhost:3002/app/s/2',{redirect:'manual'});
 assert(redirect.headers.get('location')?.endsWith('/app/requests'));
 console.log('Two-step inbox delivery and SMS alias passed');
 await button('تغییر اطلاعات ورود').click();
 const replacement=randomBytes(24).toString('hex');
 await page.locator('[name=username]').fill('changed.qa');
 await page.locator('[name=current]').fill(password);
 await page.locator('[name=next]').fill(replacement);
 await page.locator('[name=confirm]').fill(replacement);
 await button('ذخیره و خروج از همه دستگاه‌ها').click();
 await button('ورود به داشبورد').waitFor();
 await page.locator('[name=username]').fill(user);
 await page.locator('[name=password]').fill(password);
 await button('ورود به داشبورد').click();
 await page.getByText('نام کاربری یا گذرواژه صحیح نیست').waitFor();
 await page.locator('[name=username]').fill('changed.qa');
 await page.locator('[name=password]').fill(replacement);
 await button('ورود به داشبورد').click();
 await button('نمای کلی').waitFor();
 console.log('Desk UI: credentials changed, old login rejected, new login verified');
 await button('خروج امن').click();
 await button('ورود به داشبورد').waitFor();
 assert.deepEqual(errors,[]);
 assert.equal(tested.size,expected);assert.equal(problems.length,0);
 console.log('Desk UI: finance, timeline, membership, Persian edit, mobile width and logout passed');
}finally{await browser?.close();panel.kill();api.kill()}


