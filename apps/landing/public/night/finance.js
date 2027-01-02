let requestedPlan=""
function connectLead(){
  const form=document.querySelector('main form')
  const privacy=document.createElement('details')
  privacy.className='guide'
  privacy.innerHTML='<summary>'+t('حریم خصوصی','Privacy')+'</summary><p>'+t(
    'نام ساختمان، محله، تعداد واحدها و شماره همراه برای پیگیری در اختیار تیم اُرُسی قرار می‌گیرد. در صورت تأیید پیامکی، شماره به سرویس پیامک ارسال می‌شود. کد را به کسی ندهید.',
    'Orosi staff receive your building name, area, unit count and phone for follow-up. For SMS verification the provider receives your number. Never share your code.'
  )+'</p>'
  form.querySelector('small a').remove()
  form.querySelector('small').after(privacy)
  const [name,count,area,phone,agree]=form.querySelectorAll('input')
  name.maxLength=90;area.maxLength=80;count.max=orosiPricing.units.max
  phone.autocomplete='tel';phone.removeAttribute('pattern')
  const submit=form.querySelector('button:not([type=button])')
  // Public Vercel previews must never forward visitor information to shared APIs.
  if(location.hostname.endsWith('.vercel.app') && location.hostname!=='orosi-sandy.vercel.app'){
    form.querySelector('small').textContent=t('پیش‌نمایش خصوصی · داده‌های نمونه فقط در همین صفحه می‌مانند. پیامک و درخواست واقعی ارسال نمی‌شود.','Private preview. Sample data stays on this page. No SMS or request will be sent.')
    name.value=t('ساختمان رویال','Royal Tower');name.readOnly=true
    area.value=t('محله نمونه','Sample');area.readOnly=true
    phone.value='09•• ••• ••••';phone.readOnly=true
    agree.parentElement.hidden=true;agree.required=false
    submit.textContent=t('مشاهده نمونه پیگیری','Preview follow-up')
    form.onsubmit=e=>{
      e.preventDefault()
      const result=document.createElement('p')
      result.setAttribute('role','status')
      result.textContent=t('نمونه درخواست راه‌اندازی · ','Example setup request · ')+fa(+count.value)+t(' واحد · کد نمایشی DEMO-64 · اطلاعاتی ارسال نشد.',' units · Sample ID DEMO-64 · Nothing was submitted.')
      submit.replaceWith(result)
    }
    return
  }
  const msg=document.createElement('p')
  msg.setAttribute('role','status')
  const receiptKey='orosi.setup.language'
  function showReceipt(data){
    form.replaceChildren(msg)
    msg.textContent=data.received?
      t('درخواست تماس دریافت شد. درخواست‌های تکراری فقط یک بار پیگیری می‌شوند. شماره در تماس تیم اُرُسی بررسی می‌شود.','Request received. Duplicate requests are handled once. Our team will verify your phone on the call.'):
      (data.duplicate?t('درخواست باز دارید. ','Already received. '):t('درخواست ثبت شد. ','Request received. '))+t('کد پیگیری ','Tracking ID ')+data.tracking+t(' · تیم اُرُسی برای هماهنگی راه‌اندازی تماس می‌گیرد.',' · Our team will contact you for setup.')
    // Carry only the confirmation across a language switch, never form fields or OTPs.
    language.addEventListener('click',()=>{
      if(form.isConnected)try{
        sessionStorage.setItem(receiptKey,JSON.stringify({data,expires:Date.now()+30000}))
      }catch{}
    },{capture:true,once:true})
  }
  try{
    const saved=JSON.parse(sessionStorage.getItem(receiptKey))
    sessionStorage.removeItem(receiptKey)
    if(saved?.expires>Date.now() && (saved.data?.received || saved.data?.tracking)){
      showReceipt(saved.data)
      return
    }
  }catch{}
  const preference=document.createElement('label')
  preference.textContent=t('طرح مورد علاقه (اختیاری)','Preferred plan (optional)')
  const plan=document.createElement('select')
  plan.add(new Option(t('انتخاب هنگام تماس','Decide during the call'),''))
  for(const [key,[title]] of Object.entries(plans))plan.add(new Option(title,key))
  plan.value=requestedPlan
  plan.style.cssText='display:block;width:100%;font:inherit;color:inherit;background:#102234;border:1px solid currentColor;border-radius:12px;padding:10px'
  preference.append(plan)
  agree.closest('label').before(preference)
  const digits=s=>s.replace(/[۰-۹٠-٩]/g,x=>String(x.charCodeAt(0)%16)).replace(/[ -]/g,'')
  const label=document.createElement('label')
  label.innerHTML=t('کد پیامکی شش‌رقمی','Six-digit SMS code')+'<input inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr">'
  const code=label.querySelector('input')
  const edit=document.createElement('button')
  edit.type='button';edit.textContent=t('تغییر شماره یا ارسال مجدد','Change number or resend')
  submit.before(label,msg);submit.after(edit)
  let challenge,callback=false
  function reset(){
    challenge=null;code.value='';msg.textContent=''
    edit.hidden=label.hidden=true;code.required=phone.readOnly=false
    submit.textContent=t('دریافت کد تأیید','Send verification code')
  }
  reset()
  let ready=false
  async function loadOptions(){
    submit.disabled=true
    msg.textContent=t('در حال بررسی روش پیگیری…','Checking available contact options…')
    try{
      const response=await fetch('/api/leads/options',{cache:'no-store',signal:AbortSignal.timeout(6000)})
      const data=response.ok?await response.json():null
      if(typeof data?.sms!=='boolean')throw Error()
      ready=true
      callback=!data.sms
      msg.textContent=''
      submit.textContent=callback?t('ثبت درخواست تماس','Request a call'):t('دریافت کد تأیید','Send verification code')
      form.querySelector('small').textContent=callback?t('برای هماهنگی با شما تماس می‌گیریم. حساب کاربری ایجاد نمی‌شود.','We will call you for setup. No account is created.'):t('پس از تأیید پیامکی، کد پیگیری دریافت می‌کنید و برای راه‌اندازی با شما تماس می‌گیریم.','Verify by SMS for a tracking code and a setup call.')
    }catch{
      msg.textContent=t('روش پیگیری مشخص نشد. اتصال را بررسی کنید.','Unable to load contact options. Check your connection.')
      submit.textContent=t('تلاش دوباره','Retry')
    }finally{
      submit.disabled=false
      submit.type=ready?'submit':'button'
    }
  }
  submit.onclick=event=>{if(!ready){event.preventDefault();loadOptions()}}
  loadOptions()
  edit.onclick=()=>{reset();phone.focus()}
  form.onsubmit=async event=>{
    event.preventDefault()
    if(submit.disabled||!ready)return
    const mobile=digits(phone.value)
    if(!/^(?:0|\+98|0098)?9\d{9}$/.test(mobile)){
      msg.textContent=t('شماره همراه را مانند ۰۹۱۲۱۲۳۴۵۶۷ وارد کنید.','Enter a valid Iranian mobile number.');return
    }
    const payload={phone:mobile,consent:agree.checked}
    if((callback||challenge)&&plan.value)payload.plan=plan.value
    if(callback)Object.assign(payload,{name:name.value.trim(),area:area.value.trim(),units:Number(count.value)})
    if(challenge)Object.assign(payload,{challenge,name:name.value.trim(),area:area.value.trim(),units:Number(count.value),code:digits(code.value)})
    submit.disabled=edit.disabled=true
    msg.textContent=t('در حال بررسی…','Checking…')
    try{
      const res=await fetch(callback?'/api/leads/callback':challenge?'/api/leads':'/api/leads/code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)})
      if(!res.ok){
        msg.textContent=res.status===429?t('لطفاً یک دقیقه صبر کنید.','Wait a minute before retrying.'):res.status===400?t('اطلاعات یا کد را بررسی کنید. کد دو دقیقه معتبر است.','Check details and code. Codes expire after two minutes.'):t('سرویس در دسترس نیست. دوباره تلاش کنید.','Service unavailable. Please retry.')
        return
      }
      const data=await res.json()
      if(callback&&data.received){
        showReceipt({received:true})
        return
      }
      if(!challenge&&data.challenge){
        challenge=data.challenge;edit.hidden=label.hidden=false;code.required=phone.readOnly=true
        submit.textContent=t('تأیید و ثبت درخواست','Verify and submit')
        msg.textContent=t('کد تا دو دقیقه معتبر است.','Code valid for two minutes.')
        code.focus();return
      }
      if(!data.tracking)throw Error()
      showReceipt({tracking:data.tracking,duplicate:!!data.duplicate})
    }catch{msg.textContent=t('پاسخ دریافت نشد. دوباره تلاش کنید.','No confirmation received. Retry.')}
    finally{submit.disabled=edit.disabled=false}
  }
}

function monthlyIcon(key){
  const paths={
    bill:'M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6M9 12h4',
    paid:'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM8 12l3 3 5-6',
    due:'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM12 7v5l4 2',
    cost:'M20 7H5a2 2 0 0 1 0-4h12v4M3 5v13a2 2 0 0 0 2 2h15V7M21 11h-5a2.5 2.5 0 0 0 0 5h5z',
    net:'M3 4v16h18M6 15l5-6 4 3 6-8M15 4h6v6',
    reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
    report:'M4 3h16v18H4zM8 16v-4m4 4V7m4 9v-6',
    tag:'M3 3h9l10 10-9 9L3 12zM8 7a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
    home:'M3 21h18M6 21V10Q6 5 12 2q6 3 6 8v11M6 11h12M12 11v10M6 16h12',
    manager:'M12 2l8 4v6q0 6-8 10-8-4-8-10V6zM8 12l3 3 5-6',
    calc:'M5 2h14v20H5zM9 6h6M9 11h1m4 0h1m-6 5h1m4 0h1',
    person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a8 6 0 0 1 16 0v2',
    key:'M12 9a5 5 0 1 1-5-5 5 5 0 0 1 5 5Zm-1 3 9 9m-4-4 3-3m-1 5 3-3'
  }
  return '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>'
}
function monthlyWindow(){
  const pane=(x,y,scale)=>'<g transform="translate('+x+' '+y+') scale('+scale+')" stroke="#efc987" stroke-width="1.4" stroke-linejoin="round"><path fill="#092c50" d="M2 136V57Q2 24 50 2Q98 24 98 57V136Z"/><path fill="none" d="M7 131V57Q7 27 50 8Q93 27 93 57V131Z"/>'+
    Array.from({length:8},(_,i)=>'<path transform="rotate('+i*45+' 50 59)" fill="'+['#a61b20','#067c69','#cf801a','#233d81'][i%4]+'" d="M50 59L37 39 50 19 63 39Z"/>').join('')+
    '<path fill="#ffd78c" d="M50 49l10 10-10 10-10-10z"/><path fill="none" d="M7 59h86M7 100h86M7 115h86M22 87v44M50 69v62M78 87v44"/><path fill="#139a92" d="M36 100l14 15-14 15-14-15zm28 0 14 15-14 15-14-15z"/></g>'
  return '<svg class="monthlyGlass" aria-hidden="true" viewBox="0 0 262 142">'+pane(2,34,.75)+pane(81,0,1)+pane(185,34,.75)+'<path d="M0 139h262" stroke="#efc987"/></svg>'
}

function financeDemo(root){
  root.innerHTML=`
    <div class="demoHead">${monthlyWindow()}<div><small>${t('ساختمان رویال  /  ۶۴ واحد  /  داده‌های آزمایشی','Royal  /  64 units  /  Sample data')}</small>
    <h2>${t('حساب این ماه ساختمان','This month at a glance')}</h2></div>
    <button id="restart">${monthlyIcon("reset")}${t('از ابتدا','Reset')}</button></div>
    <div class="roles"></div><div class="figures" aria-live="polite"></div>
    <div class="demoLine"><div class="progress"><div></div></div><strong></strong></div>
    <div class="action"></div><div class="demoLinks"><a href="#report">${monthlyIcon('report')}${t('نمونه گزارش ساختمان دیگر','Another building’s sample report')}</a><a href="#price">${monthlyIcon('tag')}${t('تعرفه‌ها','Pricing')}</a><a href="#lobby">${monthlyIcon('home')}${t('تور ساختمان','Building tour')}</a></div>`
  const q=s=>root.querySelector(s)
  let role=0,stage=0,amount=0
  function draw(){
    const resident=role>=2
    const paid=resident?1500000:112000000
    const bill=resident?2000000:128000000
    const spent=86000000+(stage===3?amount:0)
    const tiles=[[t('شارژ ماه','Billed'),bill],[t('پرداخت‌شده','Paid'),paid],[t('مانده بدهی','Outstanding'),bill-paid]]
    if(!resident)tiles.push([t('هزینه پرداخت‌شده','Paid expenses'),spent],[t('خالص جریان نقدی','Net cash flow'),paid-spent])
    q('.figures').innerHTML=tiles.map(([label,value],i)=>'<div><span>'+monthlyIcon(['bill','paid','due','cost','net'][i])+label+'</span>'+'<b>'+fa(value)+'</b>'+t('تومان','tomans')+'</div>').join('')
    q('.progress div').style.width=paid/bill*100+'%'
    q('.demoLine strong').textContent=fa(paid/bill*100)+t('٪ وصول شده','% collected')
    const a=q('.action')
    a.replaceChildren()
    const say=document.createElement('p')
    a.append(say)
    if(resident){
      say.textContent=role===2?t('واحد ۱۲ · جزئیات پرداخت و مانده حساب شما','Unit 12 · Your payments and balance'):t('واحد ۱۲ · برای بررسی هزینه‌های مشترک گزارش ماه را ببینید.','Unit 12 · Review common expenses in the monthly report.')
      return
    }
    const b=document.createElement('button')
    if(!stage){
      say.textContent=t('هزینه سرویس آسانسور را برای تأیید ارسال کنید.','Submit an elevator service expense for approval.')
      const field=document.createElement('input')
      field.type='number';field.min=1;field.max=1000000000;field.required=true;field.value=2400000
      const label=document.createElement('label')
      label.textContent=t('مبلغ آزمایشی (تومان)','Sample expense (tomans)')
      label.append(field);a.append(label)
      b.textContent=t('ارسال برای تأیید','Submit for approval')
      b.onclick=()=>{if(field.reportValidity()){amount=+field.value;stage=1;draw()}}
    }else if(stage===1){
      say.textContent=fa(amount)+t(' تومان در انتظار تأیید مدیر است. موجودی تغییری نکرده است.',' tomans pending manager approval. Balance unchanged.')
      b.textContent=role?t('مشاهده از دید مدیر','View as manager'):t('تأیید هزینه نمونه','Approve sample expense')
      b.onclick=()=>{if(role)q('.roles button').click();else{stage=2;draw()}}
    }else if(stage===2){
      say.textContent=t('هزینه تأیید شد. تا پرداخت، جریان نقدی تغییر نمی‌کند.','Approved. Cash flow stays unchanged until payment.')
      b.textContent=t('ثبت پرداخت نمونه','Record sample payment')
      b.onclick=()=>{stage=3;draw()}
    }else{
      say.textContent=t('هزینه پرداخت شد و جریان نقدی کاهش یافت.','Payment recorded. Net cash flow decreased.')
      b.textContent=t('چاپ گزارش نمونه','Print sample report');b.onclick=()=>window.print()
    }
    a.append(b)
  }
  t(['مدیر','حسابدار','ساکن','مالک'],['Manager','Accountant','Resident','Owner']).forEach((title,i)=>{
    const b=document.createElement('button');b.textContent=title
    b.insertAdjacentHTML('afterbegin',monthlyIcon(['manager','calc','person','key'][i]))
    q('.roles').append(b)
    b.onclick=()=>{role=i;for(const btn of q('.roles').children)btn.setAttribute('aria-pressed',btn===b);draw()}
  })
  q('#restart').onclick=()=>{stage=amount=0;q('.roles button').click()}
  q('#restart').click()
}

function guidePage(){
  const answers=t([
    ['چگونه شروع کنیم؟','نام ساختمان، تعداد واحدها و شماره همراه را وارد کنید. در صورت دریافت کد پیگیری، آن را نگه دارید. تیم راه‌اندازی برای بررسی نیازها، ورود واحدها و تعیین نقش‌ها با شما تماس می‌گیرد.'],
    ['چه کسی اطلاعات مالی را می‌بیند؟','گزارش مشترک ساختمان از صورت‌حساب خصوصی واحد جداست. پیش از دعوت ساکنان، نقش و واحد هر شخص را بررسی کنید.'],
    ['تقسیم هزینه چگونه است؟','محاسبه شارژ محصول بر پایه متراژ است. روش‌های مساوی و نفری در ماشین‌حساب سایت برای مقایسه‌اند.'],
    ['ثبت درخواست چه تعهدی دارد؟','ثبت درخواست رایگان است و پرداختی انجام نمی‌شود. دو ماه نخست رایگان است. تاریخ شروع و شرایط تمدید را هنگام راه‌اندازی تأیید کنید.'],
    ['اطلاعات درخواست کجا می‌رود؟','نام ساختمان، تعداد واحد، محله و شماره همراه برای پیگیری به مدیریت کل اُرُسی می‌رسد. شماره برای ارسال کد به سرویس پیامک فرستاده می‌شود. کد را در اختیار دیگران نگذارید.'],
    ['برای بررسی مدیریت مالی از کجا شروع کنم؟','هزینه‌ها را با رسید تطبیق دهید، سقف تأیید هیئت‌مدیره را مشخص کنید و پیش از بستن ماه، مانده هر سه صندوق را بررسی کنید.']
  ],[
    ['Getting started','Submit your building details and verify your phone. Keep the tracking ID for your setup call.'],
    ['Privacy','Unit statements are separate from shared reports. Check roles before sending invitations.'],
    ['Charges','Billing uses floor area. Equal and per-person splits are illustrative.'],
    ['Trial','Requesting setup is free. The first two months are free. Confirm the start date and renewal terms during setup.'],
    ['Contact data','Platform staff receive your verified contact and building information for follow-up. The SMS provider receives your number. Never share your code.']
  ])
  const guide=en?'':'<a href="/finance-guide.html">راهنمای مالی و گزارش نمونه ←</a>'
  return '<h1>'+t('راهنمای شروع','Getting started')+'</h1><div class="panel guide">'+guide+answers.map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')+cta+'</div>'
}

function extras(k){
  if(k==='register')connectLead()
  requestedPlan=Object.hasOwn(plans,k)?k:''
  if(k==='demo')financeDemo(document.querySelector('#simulation'))
  if(k==='window'){
    const lower=document.querySelector('#lower')
    const demo=document.createElement('div');demo.className='simulation'
    lower.prepend(demo);financeDemo(demo)
    lower.append(lower.querySelector('.amen'),lower.querySelector('.end'))
    lower.insertAdjacentHTML('beforeend','<footer class="links"><b>'+t('اُرُسی · مدیریت مالی ساختمان','Orosi · Building finance')+'</b><a href="#guide">'+t('راهنما و حریم خصوصی','Guide and privacy')+'</a><a href="#story">'+t('داستان اُرُسی','Our story')+'</a><a href="#register">'+t('درخواست تماس','Request a call')+'</a><a href="/app/">'+t('ورود','Sign in')+'</a></footer>')
  }
  if(Object.hasOwn(plans,k)){
    const picker=document.createElement('div');picker.className='roles'
    const input=document.querySelector('#count');input.max=orosiPricing.units.max
    input.parentElement.after(picker)
    for(const n of [8,16,24,32,64,100]){
      const b=document.createElement('button');b.textContent=fa(n)
      b.onclick=()=>{input.value=n;input.oninput()};picker.append(b)
    }
    const table=document.createElement('div');table.className='comparison'
    picker.after(table)
    const recommend=document.createElement('details')
    recommend.className='guide'
    recommend.innerHTML='<summary>'+t('کدام طرح مناسب ساختمان ماست؟','Which plan fits?')+'</summary>'
    const choice=document.createElement('div');choice.className='roles'
    const output=document.createElement('p');output.setAttribute('aria-live','polite')
    recommend.append(choice,output);table.after(recommend)
    const needs=t(['مدیریت مالی','رزرو مشاعات','مدیریت لابی'],['Finance','Reservations','Concierge'])
    ;['price','hall','house'].forEach((key,i)=>{
      const b=document.createElement('button');b.textContent=needs[i]
      b.onclick=()=>{
        for(const other of choice.children)other.setAttribute('aria-pressed',other===b)
        output.innerHTML='<a class="pill" href="#'+key+'">'+t('بررسی طرح ','Explore ')+plans[key][0]+'</a>'
      }
      choice.append(b)
    })
    const calc=input.oninput
    input.oninput=()=>{
      calc()
      for(const b of picker.children)b.setAttribute('aria-pressed',String(b.textContent===fa(+input.value)))
      document.querySelector('#annualTotal').textContent=input.validity.valid&&input.value?
        t('پیش‌پرداخت سالانه با ','Annual total with ')+fa(annual.off)+t('٪ تخفیف · ','% off · ')+fa(plans[k][1]*units*annual.months)+t(' تومان',' tomans'):''

      table.innerHTML=input.validity.valid&&input.value?Object.entries(plans).map(([key,[name,rate]])=>'<a href="#'+key+'" '+(k===key?'aria-current="page"':'')+'><strong>'+name+'</strong><span>'+fa(rate*units)+t(' تومان در ماه',' tomans/month')+'</span></a>').join(''):''
    }
    input.oninput()
  }
}

