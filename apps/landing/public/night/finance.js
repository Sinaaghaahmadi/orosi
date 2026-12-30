function connectLead(){
  const form=document.querySelector('main form')
  const [name,count,area,phone,agree]=form.querySelectorAll('input')
  name.maxLength=90;area.maxLength=80;count.max=10000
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
  submit.disabled=true
  fetch('/api/leads/options',{cache:'no-store',signal:AbortSignal.timeout(6000)})
    .then(r=>r.ok?r.json():null).then(data=>{
      if(data?.sms!==false)return
      callback=true
      submit.textContent=t('ثبت درخواست تماس','Request a call')
      form.querySelector('small').prepend(t('شماره شما در تماس تیم اُرُسی بررسی می‌شود. حساب کاربری ایجاد نمی‌شود. ','Our team will verify your number by phone. No account is created. '))
    }).catch(()=>{}).finally(()=>{submit.disabled=false})
  edit.onclick=()=>{reset();phone.focus()}
  form.onsubmit=async event=>{
    event.preventDefault()
    if(submit.disabled)return
    const mobile=digits(phone.value)
    if(!/^(?:0|\+98|0098)?9\d{9}$/.test(mobile)){
      msg.textContent=t('شماره همراه را مانند ۰۹۱۲۱۲۳۴۵۶۷ وارد کنید.','Enter a valid Iranian mobile number.');return
    }
    const payload={phone:mobile,consent:agree.checked}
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
        form.replaceChildren(msg)
        msg.textContent=t('درخواست تماس دریافت شد. درخواست‌های تکراری فقط یک بار پیگیری می‌شوند. شماره در تماس تیم اُرُسی بررسی می‌شود.','Request received. Duplicate requests are handled once. Our team will verify your phone on the call.')
        return
      }
      if(!challenge&&data.challenge){
        challenge=data.challenge;edit.hidden=label.hidden=false;code.required=phone.readOnly=true
        submit.textContent=t('تأیید و ثبت درخواست','Verify and submit')
        msg.textContent=t('کد تا دو دقیقه معتبر است.','Code valid for two minutes.')
        code.focus();return
      }
      if(!data.tracking)throw Error()
      form.replaceChildren(msg)
      msg.textContent=(data.duplicate?t('درخواست باز دارید. ','Already received. '):t('درخواست ثبت شد. ','Request received. '))+t('کد پیگیری ','Tracking ID ')+data.tracking+t(' · تیم اُرُسی برای هماهنگی راه‌اندازی تماس می‌گیرد.',' · Our team will contact you for setup.')
    }catch{msg.textContent=t('پاسخ دریافت نشد. دوباره تلاش کنید.','No confirmation received. Retry.')}
    finally{submit.disabled=edit.disabled=false}
  }
}

function financeDemo(root){
  root.innerHTML=`
    <div class="demoHead"><div><small>${t('ساختمان رویال  /  ۶۴ واحد  /  داده‌های آزمایشی','Royal  /  64 units  /  Sample data')}</small>
    <h2>${t('حساب این ماه ساختمان','This month at a glance')}</h2></div>
    <button id="restart">${t('از ابتدا','Reset')}</button></div>
    <div class="roles"></div><div class="figures" aria-live="polite"></div>
    <div class="demoLine"><div class="progress"><div></div></div><strong></strong></div>
    <div class="action"></div><div class="demoLinks"><a href="#report">${t('گزارش ماهانه','Monthly report')}</a><a href="#price">${t('تعرفه‌ها','Pricing')}</a><a href="#lobby">${t('تور ساختمان','Building tour')}</a></div>`
  const q=s=>root.querySelector(s)
  let role=0,stage=0,amount=0
  function draw(){
    const resident=role>=2
    const paid=resident?1500000:112000000
    const bill=resident?2000000:128000000
    const spent=86000000+(stage===2?amount:0)
    const tiles=[[t('شارژ ماه','Billed'),bill],[t('پرداخت‌شده','Paid'),paid],[t('مانده بدهی','Outstanding'),bill-paid]]
    if(!resident)tiles.push([t('هزینه تأییدشده','Expenses'),spent],[t('خالص جریان نقدی','Net cash flow'),paid-spent])
    q('.figures').innerHTML=tiles.map(([label,value])=>'<div>'+label+'<b>'+fa(value)+'</b>'+t('تومان','tomans')+'</div>').join('')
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
    }else{
      say.textContent=t('هزینه تأیید شد. خالص جریان نقدی به همین مبلغ کاهش یافت.','Expense approved. Net cash flow decreased by the same amount.')
      b.textContent=t('چاپ گزارش نمونه','Print sample report');b.onclick=()=>window.print()
    }
    a.append(b)
  }
  t(['مدیر','حسابدار','ساکن','مالک'],['Manager','Accountant','Resident','Owner']).forEach((title,i)=>{
    const b=document.createElement('button');b.textContent=title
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
    ['ثبت درخواست چه تعهدی دارد؟','ثبت درخواست رایگان است و پرداختی انجام نمی‌شود. زمان پایان دوره آزمایشی، پلن و شرایط تمدید را هنگام راه‌اندازی تأیید کنید.'],
    ['اطلاعات درخواست کجا می‌رود؟','نام ساختمان، تعداد واحد، محله و شماره همراه برای پیگیری به مدیریت کل اُرُسی می‌رسد. شماره برای ارسال کد به سرویس پیامک فرستاده می‌شود. کد را در اختیار دیگران نگذارید.'],
    ['برای بررسی مدیریت مالی از کجا شروع کنم؟','هزینه‌ها را با رسید تطبیق دهید، سقف تأیید هیئت‌مدیره را مشخص کنید و پیش از بستن ماه، مانده هر سه صندوق را بررسی کنید.']
  ],[
    ['Getting started','Submit your building details and verify your phone. Keep the tracking ID for your setup call.'],
    ['Privacy','Unit statements are separate from shared reports. Check roles before sending invitations.'],
    ['Charges','Billing uses floor area. Equal and per-person splits are illustrative.'],
    ['Trial','Requesting setup is free. Confirm trial duration and renewal terms during setup.'],
    ['Contact data','Platform staff receive your verified contact and building information for follow-up. The SMS provider receives your number. Never share your code.']
  ])
  const guide=en?'':'<a href="/finance-guide.html">راهنمای مالی و گزارش نمونه ←</a>'
  return '<h1>'+t('راهنمای شروع','Getting started')+'</h1><div class="panel guide">'+guide+answers.map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')+cta+'</div>'
}

function extras(k){
  if(k==='register')connectLead()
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
    const input=document.querySelector('#count');input.max=10000
    input.after(picker)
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
      table.innerHTML=input.validity.valid&&input.value?Object.entries(plans).map(([key,[name,rate]])=>'<a href="#'+key+'">'+name+' · '+fa(rate*units)+t(' تومان در ماه',' tomans/month')+'</a>').join(''):''
    }
    input.oninput()
  }
}

