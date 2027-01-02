// BASE=http://localhost:3000/ node e2e/landing-p1.mjs (all lead requests mocked)
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)(process.env.PW_PATH ?? 'playwright')
const browser=await chromium.launch({executablePath:process.env.CHROMIUM})
try {
  const page=await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(15000)
  page.on('pageerror',console.error)
  const base=process.env.BASE ?? 'http://localhost:3000/'
  let attempts=0,codes=0
  await page.route('**/api/leads/**',route=>{
    if(route.request().url().endsWith('/options')){
      attempts++
      return attempts===1?route.fulfill({status:503}):route.fulfill({json:{sms:true}})
    }
    codes++
    return route.fulfill({json:{challenge:'test'}})
  })
  await page.goto(base+'?lang=en#register')
  await page.getByText('Retry',{exact:true}).click()
  await page.locator('form input').first().fill('Test House')
  await page.locator('input[type=tel]').fill('09121234567')
  await page.locator('input[type=checkbox]').check()
  await page.getByText('Send verification code').click()
  await page.locator('input[autocomplete=one-time-code]').fill('123456')
  await page.locator('summary').click()
  await page.locator('summary').click()
  assert.equal(await page.locator('form input').first().inputValue(),'Test House')
  assert.equal(await page.locator('input[autocomplete=one-time-code]').inputValue(),'123456')
  assert.equal(codes,1)
  await page.goto(base+'?lang=en#price')
  await page.getByText('Annual total with 10% off · 3,888,000 tomans').waitFor()
  await page.goto(base+'?lang=en#demo')
  await page.getByText('Submit for approval').click()
  await page.getByText('Approve sample expense').click()
  await page.getByText('26,000,000',{exact:true}).waitFor()
  await page.getByText('Record sample payment').click()
  await page.getByText('23,600,000',{exact:true}).waitFor()
  await page.goto(base+'#price')
  await page.locator('#annualTotal').filter({hasText:'۳٬۸۸۸٬۰۰۰'}).waitFor()
  console.log('Landing P1 passed')
} finally { await browser.close() }
