function setupInside(k){
 document.querySelector('#lower')?.remove()
 document.querySelector('#down')?.remove()
 if(k==='register'){
 const input=document.querySelector('form input[type=number]')
 const label=input.parentElement
 const group=document.createElement('div')
 label.after(group);group.className='unitPicker'
 input.id='unitNumber';label.htmlFor=input.id
 group.innerHTML='<button type="button" aria-label="'+t('کمتر','Less')+'">−</button><button type="button" aria-label="'+t('بیشتر','More')+'">+</button>'
 group.firstChild.after(input)
 input.value=units;input.inputMode='numeric'
 const update=()=>{group.firstChild.disabled=+input.value<=2; if(input.validity.valid)units=+input.value}
 group.firstChild.onclick=()=>{input.stepDown();update()}
 group.lastChild.onclick=()=>{input.value=Math.max(2,Math.floor(+input.value)+1);update()}
 input.oninput=update;input.onfocus=()=>input.select();update()
 const presets=document.createElement('div');presets.className='quick'
 for(const n of [4,8,12,24,48]){
 let b=document.createElement('button');b.type='button';b.textContent=fa(n)+t(' واحد',' units');b.onclick=()=>{input.value=n;update()};presets.append(b)}
 group.after(presets)
 }
 if(k!=='window')return
 document.querySelector('.intro').insertAdjacentHTML('afterbegin','<div class="identity">'+t('اُرُسی، نرم‌افزار مدیریت ساختمان','Orosi · Building management software')+'</div>')
 document.body.insertAdjacentHTML('beforeend','<button id="down">'+t('داخل ساختمان','Inside the building')+' ↓</button><section id="lower"><div class="amen"><div class="space"><div class="switch"></div></div><div class="info"><h2></h2><p></p><a href="#hall">'+t('امکانات پلن تالار ←','Explore Talar →')+'</a></div></div><div class="share"><div><h2>'+t('سهم هر واحد چقدره؟','How much does each unit pay?')+'</h2><p>'+t('اُرُسی شارژ رو بر اساس متراژ حساب می‌کنه و هزینه‌های روزمره، کارهای عمرانی و ذخیرهٔ استهلاک رو توی سه صندوق جدا نگه می‌داره.','Orosi calculates charges by floor area and keeps separate funds for operations, capital works and depreciation.')+'</p><a href="#fund">'+t('شارژ و صندوق‌ها ←','Charges and funds →')+'</a></div><div class="calc"><h3>'+t('مقایسهٔ روش‌های تقسیم هزینه','Compare ways to split a bill')+'</h3><div class="methods"></div><small>'+t('روش مساوی و نفری فقط برای مقایسه‌ان.','Equal and per-person splits are examples for comparison only.')+'</small><label>'+t('کل هزینه (تومان)','Total cost (tomans)')+'<input type="number" min="0" value="12000000"></label><div class="fields"></div><output aria-live="polite"></output></div></div><div class="end"><a href="#register" class="pill primary">'+t('ثبت رایگان ساختمان','Register your building free')+'</a><button onclick="window.scrollTo(0,0)">'+t('برگشت به بالا ↑','Back to top ↑')+'</button></div></section>')
 const lower=document.querySelector('#lower'),find=s=>lower.querySelector(s)
 document.querySelector('#down').onclick=()=>lower.scrollIntoView({behavior:frozen()?'instant':'smooth'})
 function choices(el,items,choose){
 items.forEach((v,i)=>{const b=document.createElement('button');b.textContent=v;el.append(b);b.onclick=()=>{for(const x of el.children)x.setAttribute('aria-pressed',x===b);choose(i)}});el.firstChild.click()
 }
 choices(find('.switch'),[t('استخر','Pool'),t('سالن اجتماعات','Assembly hall')],i=>{
 find('.space').style.backgroundImage='url(/night/rooms'+i+'.webp)'
 find('.info h2').textContent=i?t('سالن برای پنجشنبه خالیه؟','Is the hall free on Thursday?'):t('نوبت استخر کیه؟','When can I swim?')
 find('.info p').textContent=i?t('برای دورهمی بعدی، زمان خالی سالن اجتماعات رو توی اُرُسی ببین و رزروش کن.','Find an open slot for your next gathering and book the hall in Orosi.'):t('سانس استخر رو توی اُرُسی انتخاب کن. اگه پر شده، می‌تونی بری توی فهرست انتظار.','Pick a pool session in Orosi. If it’s full, join the waiting list.')
 })
 const fields=find('.fields'),calc=find('.calc')
 function compute(){
 const [cost,total,part]=[...calc.querySelectorAll('input')].map(e=>e.valueAsNumber),n=part??1
 find('output').textContent=cost>=0&&total>0&&n>0&&n<=total&&[...calc.querySelectorAll('input')].every(e=>e.validity.valid)?t('سهم واحد شما · ','Your share · ')+fa(Math.round(cost*n/total))+t(' تومان',' tomans'):t('عددها رو بررسی کن. سهم واحد نباید از کل بیشتر باشه.','Check the numbers. Your share cannot exceed the total.')
 }
 choices(find('.methods'),[t('متراژی','Floor area'),t('مساوی','Equal'),t('نفری','Per person')],i=>{
 fields.innerHTML=[[t('کل متراژ (متر مربع)','Total m²'),t('متراژ واحد','Unit m²')],[t('تعداد واحدها','Units')],[t('کل ساکن‌ها','All residents'),t('نفرات واحد','In your unit')]][i].map((s,j)=>'<label>'+s+'<input type="number" min="'+(i?1:.01)+'" step="'+(i?1:'any')+'" value="'+[[1200,85],[12],[32,3]][i][j]+'"></label>').join('');compute()
 })
 calc.oninput=compute
}
