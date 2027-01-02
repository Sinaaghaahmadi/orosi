// Atmosphere is drawn in the source photograph's coordinates.
let raf,last=0,clock=0
window.atmosphere=()=>{
 cancelAnimationFrame(raf)
 const canvas=document.querySelector('.photo canvas')
 if(!canvas)return
 const c=canvas.getContext('2d'),place=document.body.dataset.place
 if(!c)return
 function glow(x,y,r,color,strength){
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent')
 c.globalAlpha=strength;c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
 }
 function render(now){
 if(!canvas.isConnected)return
 const stop=document.body.classList.contains('stop')
 if(!stop)raf=requestAnimationFrame(render)
 if(!stop&&now-last<33)return
 if(!stop)clock+=Math.min(.04,(now-last)/1000)
 last=now
 const t=clock
 c.clearRect(0,0,1672,941);c.globalCompositeOperation='lighter'
 if(place==='roof'){
 for(let j=0;j<20;j++){
 const p=(j*.618+t*(.8+.07*(j%5)))%1
 const x=617+(j*13%56)+Math.sin(t*5+j)*p*13
 glow(x,789-p*(45+32*Math.sin(j)**2),12*(1-p)+4,'#ff8020',.7*(1-p))
 glow(x+6,780-120*p,2,'#ffb85b',.72*(1-p))
 }
 glow(640,777,128,'#ff7b32',.23+.065*Math.sin(t*9)+.04*Math.sin(t*13))
 glow(543,480,5,'#ff2900',Math.pow(Math.max(0,Math.sin(t*3)),8))
 for(let i=0;i<48;i++)glow(252+i*71%480,610+i*41%54,2.4,'#ffe9a8',.5+.45*Math.sin(i+2*t))
 }else if(place==='home'){
 for(let i=0;i<4;i++){
 c.beginPath()
 for(let j=0;j<85;j++){
 const x=416+Math.sin(j*.081-t*2+i*.9)*j*.22+Math.cos(i)*8
 c.lineTo(x,660-j)
 }
 c.strokeStyle='#ffefe0';c.lineWidth=2.2+i*.7;c.globalAlpha=.07+.04*Math.sin(t+i);c.stroke()
 }
 glow(267,276,258,'#ffb660',.12+.03*Math.sin(t))
 glow(337,795,39,'#9ccfff',.29*Math.max(0,Math.sin(2*t))**6)
 }else if(place==='lobby'||place==='frontdesk'){
 glow(202,488,140,'#ffb660',.17+.02*Math.sin(t))
 const x=1010+(t*46)%305
 glow(x,433,11,'#ffd9a1',.58);glow(x,652,22,'#ffb365',.13)
 }else if(place==="story"||place==="glass"){
 glow(344,520,450,'#ffc460',.1+.05*Math.sin(t*.6))
 for(let i=0;i<114;i++){
 const x=50+(i*137+t*6)%620,y=810-((i*59+t*9)%440)
 glow(x,y,1+i%3,'#ffdc96',.35+.3*Math.sin(t+i))
 }
 }
 }
 raf=requestAnimationFrame(render)
}
window.atmosphere()

