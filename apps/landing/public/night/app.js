const $=s=>document.querySelector(s), main=$('main'),nav=$('nav')
const arrow='<svg width="21" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 10H2M9 3l-7 7 7 7"/></svg>'
const cta='<a href="#register" class="pill primary">'+t('ثبت رایگان ساختمان','Register your building free')+' '+arrow+'</a>'
const hero=en?'<h1>A building worthy of you,<br><em>accounts worthy of the building</em></h1><p>Orosi brings charges, spending and daily life together. Whether you manage the building or live abroad, you can see where every rial goes.</p><div class="row">'+cta+'<a class="watch" href="#lobby">Step inside →</a></div>':'<h1>ساختمانی در شأن شما،<br><em>حسابی در شأن ساختمان</em></h1><p>با اُرُسی، شارژ و صندوق‌های ساختمان رو یک‌جا مدیریت می‌کنید. از مدیر تا همسایه‌ای که هزاران کیلومتر دوره، همه می‌دونن پول ساختمان کجا خرج شده.</p><div class="row">'+cta+'<a class="watch" href="#lobby"><svg viewBox="0 0 20 20" fill="currentColor"><path d="M5 2L18 10L5 18Z"/></svg>بریم داخل</a></div>'
const features=en?english.features:{
fund:['شارژ و صندوق‌ها','سهم هر واحد چقدره؟','مدیر با یه کلیک شارژ ماه رو بر اساس متراژ واحدها مشخص می‌کنه. هر کس همون موقع که پرداخت می‌کنه، رسید می‌گیره.','سه صندوق، سه حساب جدا','هزینه‌های روزمره','کارهای عمرانی','پس‌انداز برای فرسودگی ساختمان'],
ledger:[words.ledger,'اگه مبلغی رو اشتباه وارد کنیم چی؟','مبلغ اشتباه رو پاک نمی‌کنیم. یه ردیف تازه برای اصلاحش اضافه می‌کنیم تا هم مبلغ اول معلوم باشه، هم اصلاحش.','چند ردیف از حساب آذر ۱۴۰۵ (نمونه)','۱ آذر · شارژ آذر، ۲۴ واحد · ۴۳۲ میلیون تومان واریز','۳ آذر · سرویس دوره‌ای آسانسورها · ۲۸ میلیون تومان هزینه','۱۴ آذر · نگهداری روف گاردن · ۱۸ میلیون تومان هزینه'],
cost:['تأیید هزینه‌ها','خرج‌های بزرگ رو کی تأیید می‌کنه؟','اگه مبلغ از سقفی که هیئت‌مدیره تعیین کرده بیشتر باشه، پرداخت می‌مونه تا مدیر، هیئت‌مدیره و حسابدار هر سه تأییدش کنن.','مدیر ساختمان، هیئت‌مدیره، حسابدار','برای هر خرج فاکتور لازمه.','سقف هزینه رو هیئت‌مدیره تعیین می‌کنه.','هر کس هزینه‌ای رو رد کنه، دلیلش رو هم می‌نویسه.'],
report:[words.report,'این ماه چقدر خرج کردیم؟','صبح ششم هر ماه، همه می‌تونن گزارش ماه قبل رو ببینن.','گزارش آذر ۱۴۰۵، برج قوس','واریزی‌ها ۴۳۲ میلیون تومان','هزینه‌ها ۳۵۷ میلیون تومان','حساب‌ها با هم می‌خونن','مانده به ماه بعد ۷۵ میلیون تومان','هر کس سهم واحد خودش رو جدا می‌بینه. این عددها نمونه‌ان.'],
plaque:['نشان ساختمان','اگه سه ماه حساب‌ها با هم بخونن چی؟','یه لوح برنجی کنار در ورودی نصب می‌شه. کسی هم که برای خرید خونه میاد، می‌تونه اون رو ببینه.','این ساختمان حسابی روشن دارد']}
const roles=en?english.roles:{manager:['مدیر','مدیر و هیئت‌مدیره','تعیین شارژ ماه با یک کلیک','تأیید هزینه‌ها با چند امضا','دعوت ساکنان با پیامک و تعیین نقش','انتشار '+words.report+' برای همه'],resident:['ساکن','مستأجر یا مالک ساکن','صورت‌حساب واحد خودش، نه بیشتر','ثبت واریز و دریافت رسید در برنامه','پیگیری زمان تعمیر و نام مسئول آن','مهمان و مرسوله با زمان مشخص'],owner:['مالک','در تهران یا آن سوی دنیا','دیدن هر ریال، از هر جا','گواهی عدم بدهی با کد استعلام','ورود بی‌رمز با کد یک‌بارمصرف','رأی در مجمع از راه دور']}
const plans=en?english.plans:{price:['پنجره',13500,'برای وقتی که می‌خواید دخل‌وخرج ساختمون معلوم باشه','شارژ ماهانه به نسبت متراژ، با سه صندوق جدا',''+words.ledger+' با ثبت جداگانهٔ اصلاحات','تأیید هزینه‌های بالاتر از سقف هیئت‌مدیره با چند امضا','بستن ماه به دست حسابدار و گزارش ماهانه برای همه','ورود با پیامک و دعوت ساکنان با نقش','ورود همهٔ واحدها و ساکنان از یک فایل اکسل، با تشخیص خودکار ستون‌ها و پیش‌نمایش پیش از ثبت','گزارش واریز به دست ساکن، یادآوری بدهی و گواهی عدم بدهی','اطلاعیه به بلوک و واحد، و اعلام خرابی با پیگیری','رأی‌گیری ساکنان با حد نصاب'],hall:['تالار',22500,'برای برجی با استخر، سالن، باشگاه یا فضای مشترک نوبتی','رزرو استخر، سالن و باشگاه با سانس و نوبت انتظار','قراردادهای نگهداری با یادآوری پایان قرارداد','پارکینگ: جای هر واحد، رزرو جای مهمان و خبر به صاحب خودرو','درخواست و تأیید مجوز بازسازی واحدها'],house:['عمارت',31500,'برای برجی با لابی، نگهبانی و گیت ورودی','ثبت مهمان‌ها و بسته‌ها در لابی','کلید امانتی','دفتر شیفت نگهبانی و تحویل به نفر بعد']}
let units=24
const fa=n=>n.toLocaleString(t('fa-IR','en-US')),list=a=>'<ul>'+a.map(x=>'<li>'+x+'</li>').join('')+'</ul>'
const form=`<h1>${t('درخواست راه‌اندازی ارسی','Request setup')}</h1><div class="panel">
<form id="interest"><p id="stage" tabindex="-1" aria-live="polite"></p><div id="property"><label>${t('کاربری ساختمان','Building use')}<select name="sector" required><option value="">${t('انتخاب کنید','Choose')}</option><option value="RESIDENTIAL">${t('مسکونی','Residential')}</option><option value="BUSINESS">${t('تجاری یا اداری','Commercial or office')}</option></select></label>
<label>${t('نام ساختمان','Building name')}<input name="site" required maxlength="120"></label>
<label><span id="countLabel">${t('تعداد واحدها','Units')}</span><input name="count" type="number" required min="1" max="50000"></label>
<label>${t('شهر و محله','City and district')}<input name="district" maxlength="100"></label>
<button type="button" class="pill primary" id="nextStep">${t('ادامه · اطلاعات متقاضی','Next · contact')}</button></div>
<div id="contact" hidden><button type="button" class="pill" id="prevStep">${t('ویرایش ساختمان','Edit building')}</button>
<label>${t('نوع متقاضی','Applicant')}<select name="party" required><option value="PERSON">${t('حقیقی','Individual')}</option><option value="COMPANY">${t('حقوقی','Company')}</option></select></label>
<div id="corporate" hidden><label>${t('نام ثبتی شرکت','Registered name')}<input name="company" maxlength="120"></label><label>${t('شناسه ملی شرکت','Company ID')}<input name="nationalId" inputmode="numeric" maxlength="11" minlength="11"></label></div>
<label>${t('نام مسئول پیگیری یا نماینده','Contact person')}<input name="representative" required maxlength="120"></label>
<label>${t('شماره همراه','Mobile')}<input name="phone" type="tel" required dir="ltr" maxlength="25" placeholder="09xx xxx xxxx"></label>
<label><input type="checkbox" required> ${t('برای ثبت این درخواست اختیار دارم و با تماس تیم ارسی موافقم.','I am authorised and agree to a follow-up call.')}</label>
<p role="alert"></p><button type="submit" class="pill primary">${t('ارسال درخواست','Send request')}</button></div></form><section role="status" tabindex="-1" hidden></section></div>`
function render(){
let k=location.hash.slice(1)||'window', group=[features,roles,plans].find(g=>Object.hasOwn(g,k)),d=group?.[k]
const reading=/^book-(?:[1-9]|10)$/.test(k)
if(!reading&&!group&&!['register',...Object.keys(stops)].includes(k))k='window'
nav.classList.remove('open');setScene(k);document.body.classList.toggle('reading',reading)
document.body.classList.toggle('inside',k!='window'&&!stops[k]);main.className=k=='window'||stops[k]?'hero':''
for(let a of nav.children)a.classList.toggle('current',a.hash=='#'+(group?Object.keys(group)[0]:reading||historyPages[k]?'story':k))
let tabs=group?'<div class="tabs">'+Object.keys(group).map(id=>'<a class="'+(k==id?'active':'')+'" href="#'+id+'">'+group[id][0]+'</a>').join('')+'</div>':''
let html=reading?bookPage(+k.slice(5)):k=='window'?hero:k=='register'?form:stops[k]?chapter(k):''
if(group==features)html=tabs+'<h1>'+d[1]+'</h1><p>'+d[2]+'</p><div class="panel"><h2>'+d[3]+'</h2>'+list(d.slice(4))+cta+'</div>'
if(k==='plaque')html+='<a class="return" href="#entrance">'+t('لوح رو کنار در ببین','See the plaque at the entrance')+'</a>';if(k==='ledger')html+='<a class="return" href="#roof">'+t('بریم روف گاردن ←','Visit the roof garden →')+'</a>';if(group==roles)html='<h1>'+t('کی چی رو می‌بینه؟','Who can see what?')+'</h1><p>'+t('حساب ساختمان رو همه می‌بینن. صورت‌حساب هر واحد فقط برای خودشه.','Everyone can see the building’s accounts. Each unit’s statement is private.')+'</p>'+tabs+'<div class="panel"><h2>'+d[1]+'</h2>'+list(d.slice(2))+cta+'</div>'
if(group==plans)html='<h1>'+t('اشتراک ساختمون شما چقدر می‌شه؟','What will your building pay?')+'</h1><p>'+t('دو ماه اول، تا اولین گزارش ماهانه، رایگانه.','The first two months are free, through your first monthly report.')+'</p><label>'+t('ساختمونتون چند واحد داره؟','How many units are there?')+'<input id="count" type="number" min="2" value="'+units+'"></label>'+tabs+'<div class="panel"><h2>'+d[0]+'</h2>'+d[2]+'<div class="price"></div>'+t('هر واحد ','Per unit · ')+''+fa(d[1])+''+t(' تومان در ماه',' tomans a month')+''+cta+'<br>'+({price:t('حساب کامل ساختمان:','Building accounts'),hall:t('همهٔ پنجره، به‌علاوه:','Everything in Panjereh, plus'),house:t('همهٔ تالار، به‌علاوه:','Everything in Talar, plus')})[k]+list(d.slice(3))+'</div>'
main.innerHTML='<div class="intro">'+html+'</div>'
setupInside(k)
if(reading)bindBook();if(group==plans){const input=$('#count');input.oninput=()=>{$('.price').textContent=input.value&&input.validity.valid?fa((units=+input.value)*d[1])+''+t(' تومان در ماه',' tomans a month')+'':t('از ۲ واحد به بالا','Enter at least 2 units')};input.oninput()}
if(k==='register'){
 const f=$('#interest'),corp=$('#corporate'),msg=f.querySelector('[role=alert]'),done=f.nextElementSibling
 const first=$('#property'),second=$('#contact'),stage=$('#stage')
 const step=next=>{
   first.hidden=next;second.hidden=!next
   stage.textContent=next?t('۲ از ۲ · درخواست برای ','2 of 2 · ')+f.elements.site.value:t('۱ از ۲ · مشخصات ساختمان','1 of 2 · building')
   if(next)stage.focus()
 }
 step(false)
 $('#prevStep').onclick=()=>{step(false);stage.focus()}
 $('#nextStep').onclick=()=>{
   for(const field of first.querySelectorAll('input,select'))if(!field.reportValidity())return
   step(true)
 }
 const update=()=>{
   corp.hidden=f.elements.party.value!=='COMPANY'
   corp.querySelectorAll('input').forEach(el=>{el.disabled=corp.hidden;el.required=!corp.hidden})
   $('#countLabel').textContent=f.elements.sector.value==='BUSINESS'?t('تعداد دفترها و مغازه‌ها','Offices and shops'):t('تعداد واحدها','Units')
 }
 f.onchange=update;update()
 f.addEventListener('keydown',e=>{if(e.key==='Enter'&&!first.hidden&&e.target.tagName==='INPUT'){e.preventDefault();$('#nextStep').click()}})
 f.onsubmit=async e=>{
   e.preventDefault()
   if(!first.hidden){$('#nextStep').click();return}
   const btn=f.querySelector('[type=submit]');if(btn.disabled)return
   const x=Object.fromEntries(new FormData(f));btn.disabled=true;$('#prevStep').disabled=true;msg.textContent=t('در حال ثبت…','Sending…')
   try{
    const r=await fetch('/api/service-interest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...x,name:x.site,count:Number(x.count),consent:true})})
    const data=await r.json()
    if(!r.ok||!data.code){msg.textContent=!en&&typeof data.message==='string'?data.message:t('اطلاعات را بررسی و دوباره تلاش کنید.','Check details and retry.');return}
    f.hidden=true;done.hidden=false;done.textContent=t('درخواست برای تیم ارسی ثبت شد. کد پیگیری ','Request received. Reference ')+data.code;done.focus()
   }catch{msg.textContent=t('ثبت تأیید نشد. اتصال را بررسی و دوباره تلاش کنید.','Not confirmed. Check connection and retry.')}
   finally{btn.disabled=false;f.querySelector('#prevStep').disabled=false}
 }
}
window.scrollTo(0,0)
}
onhashchange=render;render()
nav.onclick=()=>nav.classList.remove('open')
onkeydown=e=>{if(e.key=='Escape'){if(nav.classList.contains('open'))nav.classList.remove('open');else if(document.body.classList.contains('tour'))location.hash='window'}}
for(let i=0;i<78;i++)$('.stars').insertAdjacentHTML('beforeend','<i style="left:'+Math.random()*100+'%;top:'+Math.random()*68+'%;animation-delay:-'+Math.random()*8+'s"></i>')
let paused=!matchMedia('(prefers-reduced-motion: reduce)').matches
$('#pause').onclick=()=>{paused=!paused;document.body.classList.toggle('stop',paused);if(paused)window.flightCancel?.();if(document.body.classList.contains('tour'))schedule();$('.art').style.translate='none';$('#pause').setAttribute('aria-label',paused?t('ادامهٔ حرکت','Resume motion'):t('توقف حرکت','Pause motion'));$('#pause').innerHTML='<svg width="20" height="20" fill="currentColor"><path d="'+(paused?'M5 2L18 10L5 18Z':'M5 4h3v12H5zM12 4h3v12h-3z')+'"/></svg>'};$('#pause').click()
onpointermove=e=>{if(!paused&&e.pointerType=='mouse'&&!document.body.classList.contains('tour'))$('.art').style.translate=(e.clientX/innerWidth-.5)*8+'px '+(e.clientY/innerHeight-.5)*7+'px'}
let audio
$('#sound').onclick=()=>{if(!audio){audio=new AudioContext();for(let [i,hz] of [146.83,220,293.66,369.99,440,554.37].entries()){let o=audio.createOscillator(),gain=audio.createGain(),lfo=audio.createOscillator(),depth=audio.createGain();o.frequency.value=hz;gain.gain.value=.018;lfo.frequency.value=.035+i*.011;depth.gain.value=.017;lfo.connect(depth).connect(gain.gain);o.connect(gain).connect(audio.destination);o.start();lfo.start()}}let on=$('#sound').classList.toggle('on');$('#sound').setAttribute('aria-pressed',on);on?audio.resume():audio.suspend()}
