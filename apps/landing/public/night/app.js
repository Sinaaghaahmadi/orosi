const $=s=>document.querySelector(s), main=$('main'),nav=$('nav')
const arrow='<svg width="21" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 10H2M9 3l-7 7 7 7"/></svg>'
const cta='<a href="#register" class="pill primary">'+t('درخواست راه‌اندازی رایگان','Request free setup')+' '+arrow+'</a>'
const hero=en?'<h1>One building,<br><em>clear accounts for all</em></h1><p>Calculate unit charges, approve expenses and share monthly fund reports with residents.</p><div class="row">'+cta+'<a class="watch" href="#demo">Explore the demo →</a></div>':'<h1>ساختمانی در شأن شما،<br><em>حسابی روشن برای همه</em></h1><p>شارژ واحدها را حساب کنید، هزینه‌ها را تأیید کنید و گزارش ماهانه را با ساکنان به اشتراک بگذارید.</p><div class="row">'+cta+'<a class="watch" href="#demo"><svg viewBox="0 0 20 20" fill="currentColor"><path d="M5 2L18 10L5 18Z"/></svg>مشاهده دموی مالی</a></div>'
const features=en?english.features:{
fund:['شارژ و صندوق‌ها','سهم هر واحد چقدره؟','مدیر با یه کلیک شارژ ماه رو بر اساس متراژ واحدها مشخص می‌کنه. هر کس همون موقع که پرداخت می‌کنه، رسید می‌گیره.','سه صندوق، سه حساب جدا','هزینه‌های روزمره','کارهای عمرانی','پس‌انداز برای فرسودگی ساختمان'],
ledger:[words.ledger,'اگه مبلغی رو اشتباه وارد کنیم چی؟','مبلغ اشتباه رو پاک نمی‌کنیم. یه ردیف تازه برای اصلاحش اضافه می‌کنیم تا هم مبلغ اول معلوم باشه، هم اصلاحش.','چند ردیف از حساب آذر ۱۴۰۵ (نمونه)','۱ آذر · شارژ آذر، ۲۴ واحد · ۴۳۲ میلیون تومان واریز','۳ آذر · سرویس دوره‌ای آسانسورها · ۲۸ میلیون تومان هزینه','۱۴ آذر · نگهداری روف گاردن · ۱۸ میلیون تومان هزینه'],
cost:['تأیید هزینه‌ها','خرج‌های بزرگ رو کی تأیید می‌کنه؟','اگه مبلغ از سقفی که هیئت‌مدیره تعیین کرده بیشتر باشه، پرداخت می‌مونه تا مدیر، هیئت‌مدیره و حسابدار هر سه تأییدش کنن.','مدیر ساختمان، هیئت‌مدیره، حسابدار','برای هر خرج فاکتور لازمه.','سقف هزینه رو هیئت‌مدیره تعیین می‌کنه.','هر کس هزینه‌ای رو رد کنه، دلیلش رو هم می‌نویسه.'],
report:[words.report,'این ماه چقدر خرج کردیم؟','صبح ششم هر ماه، همه می‌تونن گزارش ماه قبل رو ببینن.','گزارش آذر ۱۴۰۵، برج قوس','واریزی‌ها ۴۳۲ میلیون تومان','هزینه‌ها ۳۵۷ میلیون تومان','حساب‌ها با هم می‌خونن','مانده به ماه بعد ۷۵ میلیون تومان','هر کس سهم واحد خودش رو جدا می‌بینه. این عددها نمونه‌ان.'],
plaque:['نشان ساختمان','اگه سه ماه حساب‌ها با هم بخونن چی؟','یه لوح برنجی کنار در ورودی نصب می‌شه. کسی هم که برای خرید خونه میاد، می‌تونه اون رو ببینه.','این ساختمان حسابی روشن دارد']}
const roles=en?english.roles:{manager:['مدیر','مدیر و هیئت‌مدیره','تعیین شارژ ماه با یک کلیک','تأیید هزینه‌ها با چند امضا','دعوت ساکنان با پیامک و تعیین نقش','انتشار '+words.report+' برای همه'],resident:['ساکن','مستأجر یا مالک ساکن','صورت‌حساب واحد خودش، نه بیشتر','ثبت واریز و دریافت رسید در برنامه','پیگیری زمان تعمیر و نام مسئول آن','مهمان و مرسوله با زمان مشخص'],owner:['مالک','در تهران یا آن سوی دنیا','دیدن هر ریال، از هر جا','گواهی عدم بدهی با کد استعلام','ورود بی‌رمز با کد یک‌بارمصرف','رأی در مجمع از راه دور']}
roles.accountant=t(['حسابدار','دفتر حساب ساختمان','بررسی واریزها و تطبیق هزینه‌ها','بستن ماه و آماده‌سازی گزارش برای ساکنان'],['Accountant','Building ledger','Reconcile deposits and expenses','Close the month and prepare reports'])
const plans=en?english.plans:{price:['پنجره',annualRates[0],'برای وقتی که می‌خواید دخل‌وخرج ساختمون معلوم باشه','شارژ ماهانه به نسبت متراژ، با سه صندوق جدا',''+words.ledger+' با ثبت جداگانهٔ اصلاحات','تأیید هزینه‌های بالاتر از سقف هیئت‌مدیره با چند امضا','بستن ماه به دست حسابدار و گزارش ماهانه برای همه','ورود با پیامک و دعوت ساکنان با نقش','ورود همهٔ واحدها و ساکنان از یک فایل اکسل، با تشخیص خودکار ستون‌ها و پیش‌نمایش پیش از ثبت','گزارش واریز به دست ساکن، یادآوری بدهی و گواهی عدم بدهی','اطلاعیه به بلوک و واحد، و اعلام خرابی با پیگیری','رأی‌گیری ساکنان با حد نصاب'],hall:['تالار',annualRates[1],'برای برجی با استخر، سالن، باشگاه یا فضای مشترک نوبتی','رزرو استخر، سالن و باشگاه با سانس و نوبت انتظار','قراردادهای نگهداری با یادآوری پایان قرارداد','پارکینگ: جای هر واحد، رزرو جای مهمان و خبر به صاحب خودرو','درخواست و تأیید مجوز بازسازی واحدها'],house:['عمارت',annualRates[2],'برای برجی با لابی، نگهبانی و گیت ورودی','ثبت مهمان‌ها و بسته‌ها در لابی','کلید امانتی','دفتر شیفت نگهبانی و تحویل به نفر بعد']}
let units=orosiPricing.units.initial
const fa=n=>n.toLocaleString(t('fa-IR','en-US')),list=a=>'<ul>'+a.map(x=>'<li>'+x+'</li>').join('')+'</ul>'
const faForm='<h1>درخواست راه‌اندازی رایگان</h1><div class="panel"><form><small>برای هماهنگی راه‌اندازی با شما تماس می‌گیریم. <a href="#guide">حریم خصوصی</a></small><label>نام ساختمان *<input required pattern=".*\\S.*"></label><label>تعداد واحدها *<input required type="number" min="2"></label><label>محله<input></label><label>شمارهٔ همراه *<input required type="tel" dir="ltr" placeholder="09xx xxx xxxx" pattern="[0۰][9۹][0-9۰-۹]{9}"></label><label><input type="checkbox" required> مدیر، عضو هیئت‌مدیره یا سازندهٔ این ساختمان هستم</label><button class="pill primary">درخواست تماس</button></form></div>'
const form=en?'<h1>Request free setup</h1><div class="panel"><form><small>We will contact you for setup. <a href="#guide">Privacy</a></small><label>Building name *<input required pattern=".*\\S.*"></label><label>Number of units *<input required type="number" min="2"></label><label>Neighbourhood<input></label><label>Mobile number *<input required type="tel" dir="ltr" placeholder="09xx xxx xxxx" pattern="[0۰][9۹][0-9۰-۹]{9}"></label><label><input type="checkbox" required> I am the manager, a board member or the developer of this building</label><button class="pill primary">Register building</button></form></div>':faForm
function render(){
let k=location.hash.slice(1)||'window', group=[features,roles,plans].find(g=>Object.hasOwn(g,k)),d=group?.[k]
const reading=/^book-(?:[1-9]|10)$/.test(k)
if(!reading&&!group&&!['demo','guide','register',...Object.keys(stops)].includes(k))k='window'
closeMenu();setScene(k);document.body.classList.toggle('reading',reading)
document.body.classList.toggle('inside',k!='window'&&!stops[k]);main.className=k=='window'||stops[k]?'hero':''
for(let a of nav.children)a.classList.toggle('current',a.hash=='#'+(group?Object.keys(group)[0]:reading||historyPages[k]?'story':k))
let tabs=group?'<div class="tabs">'+Object.keys(group).map(id=>'<a class="'+(k==id?'active':'')+'" href="#'+id+'">'+group[id][0]+'</a>').join('')+'</div>':''
let html=reading?bookPage(+k.slice(5)):k=='window'?hero:k=='register'?form:stops[k]?chapter(k):''
if(group==features)html=tabs+'<h1>'+d[1]+'</h1><p>'+d[2]+'</p><div class="panel"><h2>'+d[3]+'</h2>'+list(d.slice(4))+cta+'</div>'
if(k==='plaque')html+='<a class="return" href="#entrance">'+t('لوح رو کنار در ببین','See the plaque at the entrance')+'</a>';if(k==='ledger')html+='<a class="return" href="#roof">'+t('بریم روف گاردن ←','Visit the roof garden →')+'</a>';if(group==roles)html='<h1>'+t('هر نقش چه دسترسی‌هایی دارد؟','Who can see what?')+'</h1><p>'+t('گزارش ساختمان مشترک است. صورت‌حساب هر واحد خصوصی است.','Everyone can see the building’s accounts. Each unit’s statement is private.')+'</p>'+tabs+'<div class="panel"><h2>'+d[1]+'</h2>'+list(d.slice(2))+cta+'</div>'
if(group==plans)html='<h1>'+t('تعرفهٔ اشتراک ساختمان','Building subscription plans')+'</h1><p>'+t('معادل ماهانه با پیش‌پرداخت سالانه پس از دو ماه رایگان.','Monthly equivalent with annual prepayment after two free months.')+'</p><label>'+t('تعداد واحدها','How many units are there?')+'<input id="count" type="number" min="2" max="10000" value="'+units+'"></label>'+tabs+'<div class="panel"><h2>'+d[0]+'</h2>'+d[2]+'<div class="price"></div><p id="annualTotal" aria-live="polite"></p>'+t('هر واحد ','Per unit · ')+''+fa(d[1])+''+t(' تومان در ماه',' tomans a month')+''+cta+'<br>'+({price:t('حساب کامل ساختمان:','Building accounts'),hall:t('همهٔ پنجره، به‌علاوه:','Everything in Panjereh, plus'),house:t('همهٔ تالار، به‌علاوه:','Everything in Talar, plus')})[k]+list(d.slice(3))+'</div>'
if(k==='demo')html='<h1>'+t('دموی مدیریت مالی','Financial demo')+'</h1><div id="simulation" class="simulation"></div>'+cta
if(k==='guide')html=guidePage()
main.innerHTML='<div class="intro">'+html+'</div>'
setupInside(k)
if(reading)bindBook();if(group==plans){const input=$('#count');input.oninput=()=>{$('.price').textContent=input.value&&input.validity.valid?fa((units=+input.value)*d[1])+''+t(' تومان در ماه',' tomans a month')+'':t('بین ۲ و ۱۰٬۰۰۰ واحد','Enter at least 2 units')};input.oninput()}
extras(k)
for(const a of document.querySelectorAll('nav a,.tabs a')){
 if(a.matches('.current,.active'))a.setAttribute('aria-current','page')
 else a.removeAttribute('aria-current')
}
if(arguments.length){
 const title=main.querySelector('h1')||main
 title.tabIndex=-1;title.focus({preventScroll:true})
}
window.scrollTo(0,0)
}
onhashchange=render;render()
const menu=$('.menu')
menu.onclick=()=>{
 if(nav.classList.contains('open'))return closeMenu()
 nav.classList.add('open')
 menu.setAttribute('aria-expanded','true')
 nav.querySelector('a').focus()
}
function closeMenu(){
 if(!nav.classList.contains('open'))return
 nav.classList.remove('open')
 menu.setAttribute('aria-expanded','false')
 menu.focus()
}
nav.onclick=closeMenu
onkeydown=e=>{if(e.key=='Escape'){if(nav.classList.contains('open'))closeMenu();else if(document.body.classList.contains('tour'))location.hash='window'}}
for(let i=0;i<78;i++)$('.stars').insertAdjacentHTML('beforeend','<i style="left:'+Math.random()*100+'%;top:'+Math.random()*68+'%;animation-delay:-'+Math.random()*8+'s"></i>')
let paused=!matchMedia('(prefers-reduced-motion: reduce)').matches
$('#pause').onclick=()=>{paused=!paused;document.body.classList.toggle('stop',paused);window.atmosphere?.();if(paused)window.flightCancel?.();if(document.body.classList.contains('tour'))schedule();$('.art').style.translate='none';$('#pause').setAttribute('aria-label',paused?t('ادامهٔ حرکت','Resume motion'):t('توقف حرکت','Pause motion'));$('#pause').innerHTML='<svg width="20" height="20" fill="currentColor"><path d="'+(paused?'M5 2L18 10L5 18Z':'M5 4h3v12H5zM12 4h3v12h-3z')+'"/></svg>'};$('#pause').click()
onpointermove=e=>{if(!paused&&e.pointerType=='mouse'&&!document.body.classList.contains('tour'))$('.art').style.translate=(e.clientX/innerWidth-.5)*8+'px '+(e.clientY/innerHeight-.5)*7+'px'}
let audio
$('#sound').onclick=()=>{if(!audio){audio=new AudioContext();for(let [i,hz] of [146.83,220,293.66,369.99,440,554.37].entries()){let o=audio.createOscillator(),gain=audio.createGain(),lfo=audio.createOscillator(),depth=audio.createGain();o.frequency.value=hz;gain.gain.value=.018;lfo.frequency.value=.035+i*.011;depth.gain.value=.017;lfo.connect(depth).connect(gain.gain);o.connect(gain).connect(audio.destination);o.start();lfo.start()}}let on=$('#sound').classList.toggle('on');$('#sound').setAttribute('aria-pressed',on);on?audio.resume():audio.suspend()}

