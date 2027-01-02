import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';

export async function landingChecks(browser) {
  for (const [width, locale] of [[375,''],[1440,''],[390,'/en'],[320,'']]) {
    const page = await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    let sent;
    await page.route('**/*',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/leads/options')return route.fulfill({json:{sms:width!==320}});
      if(path==='/api/leads/callback'){sent=route.request().postDataJSON();return route.fulfill({json:{received:true}})}
      if(path==='/api/leads/code')return route.fulfill({json:{challenge:'test'}});
      if(path==='/api/leads'){
        sent=route.request().postDataJSON();
        return route.fulfill({json:{tracking:'ABCD1234'}});
      }
      const file=path==='/'||path==='/en'||path==='/en/'?'/night/index.html':path;
      if(!file.startsWith('/night/'))return route.abort();
      return route.fulfill({path:fileURLToPath(new URL('../../landing/public'+file,import.meta.url))});
    });
    await page.goto('https://orosi.test'+locale+'/');
    const el=s=>page.locator(s);
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1), 'overflow '+width+' '+page.url());
    await fits();
    await el('.watch').click();
    await el('#simulation .action button').click();
    await el('#simulation .action button').click();
    assert.equal(await el(".figures b").last().innerText(),locale?"26,000,000":"۲۶٬۰۰۰٬۰۰۰");
    await el("#simulation .action button").click();
    assert.equal(await el('.figures b').last().innerText(),locale?'23,600,000':'۲۳٬۶۰۰٬۰۰۰');
    await fits();
    await el('.roles button').nth(2).click();
    assert.equal(await el('.figures b').count(),3);
    await el('.demoLinks a').nth(1).click();
    await el('.roles button').nth(4).click();
    await fits();
    await el('main a[href="#register"]').first().click();
    await el('#unitNumber').waitFor();
    assert.equal(await el('#unitNumber').inputValue(),'64');
    await fits();
    await el('form input').first().fill('رویال');
    await el('[type=tel]').fill('۰۹۱۲۱۲۳۴۵۶۷');
    await el('form [type=checkbox]').check();
    const submit=el('form button:not([type=button])');
    await submit.click();
    if(width===320){
      await page.getByText(/درخواست تماس دریافت شد/).waitFor();
      assert.equal(sent.units,64);assert.equal(sent.code,undefined);
    }else{
    await el('[autocomplete=one-time-code]').fill('۱۲۳۴۵۶');
    await submit.click();
    await page.getByText(/ABCD1234/).waitFor();
    assert.equal(sent.code,'123456');assert.equal(sent.units,64);
    }
    await page.goto('https://preview-example.vercel.app/#register');
    await el('form button:not([type=button])').click();
    await page.getByText(/DEMO-64/).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Landing passed',width,locale||'fa');
    await page.close();
  }
}

