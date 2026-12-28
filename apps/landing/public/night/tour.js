const deskTitle=t('امکانات لابی','Front desk features')
const frontDesk=[
 [t('ورود مهمون‌ها','Guest arrivals'),t('وقتی اسم و ساعت ورود مهمون‌هات رو توی اُرُسی می‌نویسی، مسئول لابی می‌دونه منتظر چه کسانیه و چه ساعتی می‌رسن.','Share your guests’ names and arrival time so the concierge knows who to expect and when.')],
 [t('تحویل بسته‌ها','Parcel deliveries'),t('مسئول لابی ساعت رسیدن بسته رو ثبت می‌کنه. برای دیدن زمان تحویل، کافیه اُرُسی رو باز کنی.','The concierge records the arrival time. Open Orosi to see when your parcel reached the desk.')],
 [t('کلید امانتی','Spare keys'),t('اگه کلیدت رو به لابی می‌سپری، مسئول لابی تحویل کلید رو توی اُرُسی ثبت می‌کنه.','When you leave a key at reception, the concierge records the handover in Orosi.')],
 [t('دفتر شیفت نگهبانی','Shift handover'),t('آخر شیفت، نگهبان با کمک دفتر شیفت، کارهای باقی‌مونده رو به همکارش تحویل می‌ده.','At the end of the shift, the guard uses the log to pass outstanding tasks to the next person.')]
]
function deskPage(){
 const rows=frontDesk.map(([title,copy],i)=>'<details name="desk" '+(i===0?'open':'')+'><summary>'+title+'</summary><p>'+copy+'</p></details>').join('')
 return '<section class="desk"><h1>'+deskTitle+'</h1>'+rows+'<div class="controls"><a href="#guest">'+t('برگشت به مهمون‌ها','Back to guests')+'</a><a href="#lobby">'+t('میز لابی','Reception')+'</a><a href="#window">'+t('نمای ساختمان','Outside')+'</a></div></section>'
}
const rooms={
 frontdesk:[deskTitle],
 entrance:[t('لوح کنار در ورودی','The plaque by the entrance'),t('سه ماه که حساب‌ها بی‌مغایرت بسته بشن، لوح برنجی اُرُسی کنار در ورودی نصب می‌شه.','After three months without a discrepancy, the building earns the brass Orosi plaque by the front door.'),t('دربارهٔ لوح','About the plaque'),'plaque','lobby'],
 lobby:[t('بسته‌م رسید؟','Did my parcel arrive?'),t('وقتی بسته‌ات می‌رسه، مسئول لابی زمان تحویل رو توی اُرُسی ثبت می‌کنه. حتی اگه خونه نباشی، می‌دونی بسته‌ات کجاست.','When a delivery arrives, the concierge logs the time in Orosi. Even while you’re out, you know where your parcel is.'),t('بسته رو ببین','See the parcel'),'parcel','guest',33,60.5],
 parcel:[t('بسته‌ات توی لابیه','Your parcel is at reception'),t('بستهٔ دیجی‌کالا روی میز لابی منتظرته. توی اُرُسی می‌تونی ببینی چه ساعتی تحویلش گرفتن.','Your Digikala parcel is waiting at the desk. In Orosi you can check when the concierge received it.'),t('امکانات ساکن‌ها','Resident features'),'resident','lobby'],
 guest:[t('مهمون‌هات رسیدن','Your guests are here'),t('قبل از رسیدن مهمون‌ها، اسم و ساعت ورودشون رو توی اُرُسی ثبت می‌کنی. مسئول لابی می‌دونه منتظر چه کسایی باشه.','Add your guests and their expected arrival time in Orosi. The concierge knows who to welcome.'),deskTitle,'frontdesk','home'],
 home:[t('شارژ این ماه چی شد؟','This month’s charges'),t('شارژت رو که واریز کردی، توی اُرُسی ثبتش کن. بعد از تأیید، رسیدش همون‌جا می‌مونه.','Once you pay your share, log the transfer in Orosi. Your verified receipt stays there for you.'),t('ریز خرج‌ها رو ببین','See the expenses'),'detail','roof',20,85,t('شارژ کجا خرج شد؟','Where did it go?'),t('توی حساب نمونهٔ آذرِ برج قوس، ۲۸ میلیون تومان برای سرویس آسانسورها و ۱۸ میلیون برای نگهداری روف گاردن ثبت شده.','In the sample Azar account for Sagittarius, lift servicing cost 28 million tomans and the roof garden cost 18 million.')],
 roof:[t('خرج روف گاردن چقدر شد؟','What did the roof garden cost?'),t('حتی اگه تورنتو باشی، می‌تونی ببینی برای روف گاردن چقدر خرج شده.','Even from Toronto, you can see exactly what went into the roof garden.'),t('چراغ‌ها رو روشن کن','Turn on the lights'),'detail','lobby',19,65,t('روف گاردن توی حساب آذر','The roof garden in Azar'),t('توی گزارش نمونهٔ برج قوس، برای نگهداری روف گاردن ۱۸ میلیون تومان خرج شده. بقیهٔ هزینه‌ها رو هم می‌تونی توی ریز حساب ساختمان ببینی.','The sample report for Sagittarius shows 18 million tomans for roof garden care. You can trace the other expenses in the building account.')]
}
const historyPages={
story:[t('اسم اُرُسی از کجا اومد؟','Where did our name come from?'),t('یه پنجره بود که به‌جای چپ و راست، رو به بالا باز می‌شد. دستت رو بذار روی دستگیره و لنگه رو بالا بکش.','In old Iranian homes, a window slid up to let the garden in. Drag the handle up to open it.'),t('پنجره رو باز کن','Open the window'),'glass'],
glass:[t('حالا حیاط پیداست','The courtyard comes into view'),t('به این پنجره می‌گفتن اُرُسی. شیشه‌ها آفتاب تند رو نرم می‌کردن و با بالا رفتن لنگه، نسیم از روی حوض تا وسط اتاق می‌اومد.','This was an orosi. Its coloured panes softened the sunlight. Lift the sash and a breeze could cross the pool and reach the room.'),t('چرا اُرُسی؟','Why Orosi?'),'today'],
today:[t('نور، این بار توی حساب ساختمان','Light on your building’s accounts'),t('اسممون رو از همون پنجره گرفتیم. وقتی شارژ می‌دی، حق داری بدونی پولت کجا رفته، کی خرج رو تأیید کرده و چقدر توی صندوق مونده.','That window gave us our name. When you pay your share, you deserve to know what it covered, who approved it and how much is left.'),t('امکانات اُرُسی','Explore Orosi'),'fund']}
const stops={...rooms,...historyPages}
let here='',detail=false,timer,autoTour=false,advance=false
const body=document.body, frozen=()=>body.classList.contains('stop')||matchMedia('(prefers-reduced-motion: reduce)').matches
const plate='<div class="facadeName" dir="rtl" role="img" aria-label="ساختمان رویال، لوح اُرُسی"><div class="brass">'+document.querySelector('.brand svg').outerHTML+'<b>اُرُسی</b><span>این ساختمان حسابی روشن دارد</span></div></div>'
const links={lobby:t('بریم لابی','Visit the lobby'),guest:t('ورود مهمون‌ها','Welcome guests'),home:t('بریم خونه','Go upstairs'),roof:t('بریم روف گاردن','Visit the roof garden')}
function setScene(k){
 const old=here
 clearTimeout(timer);here=k;detail=false
 if(!advance)autoTour=false
 advance=false
 const v=document.querySelector('#view')
 window.flightCancel?.()
 if(['lobby','home','roof'].includes(k)&&old==='window'&&!frozen())fly(k)
 body.classList.toggle('tour',!!stops[k]);body.dataset.place=k;body.classList.remove('detail')
 const retain=['story','glass'].includes(k)&&!!v.querySelector('.track')
 if(!retain){
 v.querySelectorAll('.out').forEach(el=>el.remove())
 const outgoing=v.querySelector('.frame')
 if(outgoing&&stops[k]&&!frozen()){
 outgoing.remove();outgoing.classList.add('out');v.appendChild(outgoing)
 outgoing.querySelectorAll('button').forEach(b=>b.disabled=true)
 setTimeout(()=>outgoing.remove(),950)
 }else v.replaceChildren()
 if(!stops[k])return
 const photo=k==='frontdesk'?'lobby':historyPages[k]?k==='today'?'night':'story':k
 const r=rooms[k]
 const desc={lobby:t('مسئول لابی ساختمان رویال کنار بستهٔ دیجی‌کالا','Royal Building concierge beside a Digikala parcel'),guest:t('گفت‌وگوی مهمان‌ها با مسئول لابی ساختمان رویال','Guests talking with the concierge at Royal Building'),parcel:t('بستهٔ دیجی‌کالا روی میز لابی','Digikala parcel on the reception desk'),entrance:t('حروف برجستهٔ ساختمان رویال روی سنگ ورودی','Raised gold Royal Building lettering on the entrance wall')}
 v.insertAdjacentHTML('afterbegin','<div class="frame"><div class="photo"><img alt="'+(desc[photo]||'')+'" src="/night/'+photo+'.webp"><canvas width="1672" height="941"></canvas>'+(photo==='story'?sashHTML():photo==='entrance'?plate:'')+(r?.[5]?'<button class="pin" onclick="interact()" aria-label="'+r[2]+'" style="left:'+r[5]+'%;top:'+r[6]+'%">+</button>':'')+'</div></div>')
 window.atmosphere?.()
 }
 if(k==='story'||k==='glass')bindSash(k==='glass')
 schedule()
}
function fly(k){
 const f=document.querySelector('#flight')
 f.hidden=false
 const target={roof:[32,14],home:[22,47],lobby:[29,89]}[k]
 const rect=document.querySelector('.art').getBoundingClientRect()
 const [x,y]=target
 const a=rect.left+rect.width*x/100,b=rect.top+rect.height*y/100
 const lobby=k==='lobby',duration=lobby?5200:2100
 f.innerHTML='<div class="approach"></div>'+(lobby?'<div class="door"><div class="doorShot"><img src="/night/entrance.webp" alt="">'+plate+'</div></div>':'')+'<button class="skip">'+t('رد کردن','Skip')+'</button>'
 const shot=f.querySelector('.approach'),door=f.querySelector('.door')
 shot.style.cssText='left:'+rect.left+'px;top:'+rect.top+'px;width:'+rect.width+'px;height:'+rect.height+'px;transform-origin:'+x+'% '+y+'%'
 const opts={duration:lobby?2050:duration,easing:'cubic-bezier(.42,0,.2,1)',fill:'both'}
 const bounded=(desired,lo,hi)=>Math.min(hi,Math.max(lo,desired))
 const shiftX=bounded(innerWidth*.46-a,innerWidth-a-(rect.width+rect.left-a)*2.15,(a-rect.left)*2.15-a)
 const shiftY=bounded(innerHeight*.46-b,innerHeight-b-(rect.height+rect.top-b)*2.15,(b-rect.top)*2.15-b)
 const z=innerHeight*.95
 shot.style.perspectiveOrigin=x+'% '+y+'%'
 shot.animate?.([{transform:'perspective('+z+'px) translate3d(0,0,0)'},{transform:'perspective('+z+'px) translate3d('+shiftX/2.15+'px,'+shiftY/2.15+'px,'+z*(1-1/2.15)+'px)'}],opts)
 if(door){
 door.animate?.([{opacity:0},{opacity:0,offset:.21},{opacity:1,offset:.39},{opacity:1}],{duration,fill:'both'})
 const mobile=innerWidth/innerHeight<1.1
 door.firstChild.animate?.([{transform:'translateX(0) scale(1.012)'},{transform:'translateX(0) scale(1.045)',offset:.53},{transform:'translateX('+(mobile?'-53%':'-19%')+') scale(1.38)'}],{duration:4150,delay:950,fill:'both',easing:'cubic-bezier(.32,.08,.28,1)'})
 }
 const fade=f.animate?.([{opacity:1},{opacity:1,offset:lobby?.84:.62},{opacity:0}],{duration,fill:'both'})
 body.classList.add('moving')
 let timeout=setTimeout(finish,duration)
 function finish(){clearTimeout(timeout);fade?.cancel();f.hidden=true;f.replaceChildren();body.classList.remove('moving');window.flightCancel=null}
 f.querySelector('.skip').onclick=finish;window.flightCancel=finish
}
function schedule(){
 clearTimeout(timer)
 if(autoTour&&!body.classList.contains('stop')&&!document.hidden&&stops[here])timer=setTimeout(()=>{
 if(here==='today'||here==='roof'&&detail){autoTour=false;refreshTour()}
 else if(rooms[here]?.[3]==='detail'&&!detail)interact(true)
 else nextStop()
 },10500)
}
document.addEventListener('visibilitychange',schedule)
function nextStop(){advance=true;location.hash=(rooms[here]?.[4]||historyPages[here][3])}
function interact(automatic=false){
 if(!automatic)autoTour=false
 const r=rooms[here]
 if(r[3]!=='detail'){location.hash=r[3];return}
 detail=!detail;body.classList.toggle('detail',detail)
 const pin=document.querySelector('.pin')
 pin.textContent=detail?'−':'+'
 pin.setAttribute('aria-label',detail?t('برگشت','Back'):r[2]);refreshTour();schedule()
}
function refreshTour(){document.querySelector('main').innerHTML='<div class="intro">'+chapter(here)+'</div>'}
function chapter(k){
 if(k==="frontdesk")return deskPage()
 const d=stops[k],room=rooms[k]
 const navLinks=room?['lobby','guest','home','roof'].map(id=>[id,words[id]]):[['story',t('پنجره','Window')],['glass',t('حیاط','Courtyard')],['today',t('اُرُسی امروز','Orosi today')]]
 const bar='<div class="way">'+navLinks.map(([id,text])=>'<a class="'+((['parcel','entrance'].includes(k)?'lobby':k)===id?'lit':'')+'" href="#'+id+'">'+text+'</a>').join('')+'</div>'
 const action=k==='guest'?'<a class="pill primary" href="#frontdesk">'+deskTitle+arrow+'</a>':room?detail?'<a class="pill primary" href="#ledger">'+words.ledger+arrow+'</a>':'<button class="pill primary" onclick="interact()">'+d[2]+arrow+'</button>':'<button class="pill primary" onclick="nextStop()">'+d[2]+arrow+'</button>'
 const extra=room?'<button class="watch" onclick="nextStop()">'+links[d[4]]+arrow+'</button>':'<a class="watch read" href="#book-1">'+t('داستان کامل اُرُسی','Read the full story')+arrow+'</a>'
 return bar+'<h1>'+d[detail?7:0]+'</h1><p>'+d[detail?8:1]+'</p><div class="row">'+action+extra+'</div><div class="controls"><a href="#window">'+t('نمای ساختمان','Outside')+'</a><button onclick="toggleTour()">'+(autoTour?t('توقف روایت','Pause tour'):t('پخش خودکار','Play tour'))+'</button>'+(detail?'<button onclick="interact()">'+t('برگشت','Back')+'</button>':'')+(k==='lobby'?'<a href="#frontdesk">'+deskTitle+'</a><a href="#entrance">'+t('لوح اُرُسی','Orosi plaque')+'</a>':'')+'</div>'
}
function toggleTour(){if(body.classList.contains('stop'))document.querySelector('#pause').click();autoTour=!autoTour;schedule();refreshTour()}
addEventListener('load',()=>{for(const key of ['entrance','lobby','home','roof','story','guest','parcel','court','craft']){const i=new Image();i.src='/night/'+key+'.webp'}})
