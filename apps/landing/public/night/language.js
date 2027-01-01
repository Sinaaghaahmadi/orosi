const en=location.pathname.startsWith('/en') || new URLSearchParams(location.search).get('lang')==='en'
const t=(fa,eng)=>en?eng:fa
const words={ledger:t('ریز حساب ساختمان','Account activity'),report:t('گزارش ماهانه','Monthly report'),lobby:t('لابی','Lobby'),home:t('خونه','Apartment'),roof:t('روف گاردن','Roof garden'),guest:t('مهمون‌ها','Guests'),parcel:t('بسته‌ها','Parcels')}
document.documentElement.dir=t('rtl','ltr')
document.documentElement.lang=t('fa','en')
const language=document.querySelector('#language')
language.textContent=t('EN','فارسی')
language.onclick=()=>{const url=new URL(location);url.pathname=t('/en','/');url.searchParams.delete('lang');location.assign(url)}
document.querySelector('#moreInfo').href='#guide'
const legacy=['tower','seals','year','roles','pricing','invite','tale','abroad']
if(legacy.includes(location.hash.slice(1)))location.replace(t('/','/en')+'?classic=1'+location.hash)
if(en){
 document.title='Orosi | Building charges and financial management'
 document.querySelectorAll('nav a').forEach((a,i)=>a.textContent=['Home','Features','People','Pricing','Our story','Sign in','Guide'][i])
 document.querySelectorAll('.hot span').forEach((a,i)=>a.textContent=[words.roof,'Apartment','Lobby'][i])
 document.querySelector('header .pill').firstChild.textContent='Request setup '
 document.querySelector('.menu').setAttribute('aria-label','Menu')
 document.querySelector('#sound').setAttribute('aria-label','Ambient sound')
}
const english={
features:{
fund:['Charges & funds','What does each unit pay?','The manager calculates charges by floor area in one click. Residents get a receipt when they pay.','Three separate funds','Operating expenses','Capital works','Depreciation'],
ledger:[words.ledger,'What if I enter the wrong amount?','A separate entry reverses the mistake. Both entries stay visible, so you can always follow the correction.','Azar 1405 · Sample entries','1 Azar · Charges for 24 units · 432 million tomans in','3 Azar · Lift servicing · 28 million tomans out','14 Azar · Roof garden care · 18 million tomans out'],
cost:['Approvals','Who signs off on large expenses?','Spending above the limit set by the board needs three approvals before payment.','The manager, board and accountant','Each expense needs an invoice.','The board sets the limit.','Anyone declining an expense gives a reason.'],
report:[words.report,'How much did we spend?','On the sixth morning of each month, everyone gets last month’s report.','Azar 1405 · Sagittarius','Received · 432 million tomans','Spent · 357 million tomans','No discrepancy','Carried forward · 75 million tomans','Only you see your unit’s share. Figures are illustrative.'],
plaque:['Building plaque','Three months in balance','A building earns a brass plaque after three months without a discrepancy. Even someone coming to view an apartment can see it by the entrance.','This building keeps clear accounts']},
roles:{manager:['Manager','Manager and board','Issue monthly charges in one click','Collect approvals for expenses','Invite residents by SMS and assign roles','Share a monthly report with everyone'],resident:['Resident','Tenant or owner-occupier','See your own statement','Report transfers and get a verified receipt','Track repair appointments and who is responsible','Check when guests and parcels arrive'],owner:['Owner','In Tehran or abroad','Follow every transaction','Get a verifiable clearance certificate','Sign in with a one-time code','Vote remotely at the general meeting']},
plans:{price:['Panjereh',annualRates[0],'For buildings that need a clear account','Monthly charges based on floor area and three separate funds','A permanent transaction record with reversal entries','Multiple approvals above the board’s limit','Monthly close and a report for everyone','SMS sign-in and invitations by role','Import units and residents from Excel with automatic column matching and a preview','Report transfers, send reminders and issue clearance certificates','Notices by block or unit and tracked repair requests','Resident voting with a quorum'],hall:['Talar',annualRates[1],'For buildings with shared spaces','Bookings and waiting lists for the pool, gym and hall','Maintenance contract expiry reminders','Assigned and guest parking with owner notifications','Renovation requests and approvals'],house:['Emarat',annualRates[2],'For buildings with a front desk and security team','Register guests and parcels at reception','Keep track of spare keys','Security shift log and handover']}}

if(en){
  document.querySelector('link[rel=canonical]').href='https://orosi-sandy.vercel.app/en'
  document.querySelector('meta[name=description]').content='Explore Orosi building finance, shared expenses and monthly reports. Try the 64-unit demo and compare plans.'
  document.querySelector('meta[property="og:title"]').content=document.title
}
