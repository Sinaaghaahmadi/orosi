function sashHTML(){
 // Full sliding leaf and a fixed housing. The opening is the original courtyard.
 let petals=''
 for(let i=0;i<8;i++){
 const color=['#a61b20','#067c69','#cf801a','#233d81'][i%4]
 petals+='<g transform="rotate('+45*i+' 50 50)"><path fill="'+color+'" d="M50 47L36 24 50 2 64 24Z"/><path fill="#f3b651" d="M50 16L45 25 50 34 55 25Z"/><path fill="#0b736d" d="M50 3L29 0 34 15Z"/></g>'
 }
 const pattern='<svg viewBox="0 0 300 300" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="girih" width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill="#eea343"/><g stroke="#361305" stroke-width="2.6" stroke-linejoin="round">'+petals+'<path fill="#9d151b" d="M50 27L57 34 67 33 66 43 73 50 66 57 67 67 57 66 50 73 43 66 33 67 34 57 27 50 34 43 33 33 43 34Z"/><circle cx="50" cy="50" r="9" fill="#fad361"/></g></pattern><radialGradient id="tint"><stop stop-color="#ffbe5322"/><stop offset="1" stop-color="#21080399"/></radialGradient></defs><rect width="300" height="300" fill="url(#girih)"/><rect width="300" height="300" fill="url(#tint)"/></svg>'
 return '<div class="track"><div class="leaf">'+pattern+'<i></i></div><div class="rail"></div><button class="lift"><span>⌃</span></button></div>'
}
function bindSash(open){
 const housing=document.querySelector('.track'),button=housing.querySelector('.lift')
 const label=open?t('پنجره رو ببند','Close the window'):t('پنجره رو باز کن','Open the window')
 button.setAttribute('aria-label',label);button.setAttribute('aria-expanded',open)
 button.querySelector('span').textContent=open?'⌄':'⌃'
 let start=null,progress=Number(open),drag=false
 const set=value=>{housing.style.setProperty('--pos',value);housing.style.setProperty('--light',.2+.8*value)}
 function snap(value){housing.classList.remove('dragging');set(+value);if(value!==open)location.hash=value?'glass':'story'}
 set(progress)
 button.onpointerdown=e=>{start=e.clientY;button.setPointerCapture(e.pointerId);drag=false;housing.classList.add('dragging');autoTour=false;clearTimeout(timer)}
 button.onpointermove=e=>{if(start===null)return
 const distance=start-e.clientY
 if(Math.abs(distance)>4)drag=true
 progress=Math.max(0,Math.min(1,Number(open)+distance/(housing.clientHeight*.88)))
 if(drag)set(progress)}
 button.onpointerup=()=>{start=null;housing.classList.remove('dragging');if(drag)snap(progress>.5)}
 button.onpointercancel=()=>{start=null;snap(open)}
 button.onclick=e=>{if(drag&&e.detail){drag=false;return}snap(!open)}
 button.onkeydown=e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();snap(e.key==='ArrowUp')}}
}
