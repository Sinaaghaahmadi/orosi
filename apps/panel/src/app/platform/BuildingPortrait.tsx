import {useId} from 'react';

type Address = {name:string; units:{block:string|null; floor:number}[]};
const fa=(n:number)=>n.toLocaleString('fa-IR');

function structure(units:Address['units']){
  const blocks=new Map<string,Map<number,number>>();
  for(const u of units){
    const key=u.block?.trim()||'';
    const block=blocks.get(key)??new Map<number,number>();
    block.set(u.floor,(block.get(u.floor)??0)+1);
    blocks.set(key,block);
  }
  return Array.from(blocks).sort(([a],[b])=>a.localeCompare(b,'fa',{numeric:true}))
    .map(([,floors])=>Array.from(floors).sort(([a],[b])=>a-b).map(([,count])=>count));
}

function Residence({levels,index,total,tallest}:{levels:number[];index:number;total:number;tallest:number}){
  const pitch=Math.min(23,145/Math.max(tallest,8));
  const scale=total>3?3/total:1;
  const front=total===1?(tallest<=7?130:101):total===2?94:73;
  const side=front*.19;
  const gap=total>2?11:22;
  const center=180+(index-(total-1)/2)*(front+gap+side)*scale;
  const x=-front/2,h=levels.length*pitch+23;
  const accent=['#55b9b5','#efbf77','#73bed8'][index%3];
  const cornice=tallest<=7;
  return <g transform={'translate('+center+' 194) scale('+scale+')'}>
    <path d={`M${x} 0V${-h}l${-side} -7V-7Z`} fill="#102239" stroke="#547080" strokeWidth=".7"/>
    <rect x={x} y={-h} width={front} height={h} fill="#345065"/>
    <rect x={x+4} y={-h} width={front-8} height={h} fill="#162b42"/>
    <path d={`M${x-2} ${-h}l${-side} -7h${front+4}l${side} 7Z`} fill="#6c8b92"/>
    <rect x={x-2} y={-h} width={front+4} height="3" fill="#dbb176"/>
    <path d={`M-19 ${-h}v-8h31l6 4v4`} fill="#263b52" stroke="#98abaa" strokeWidth=".9"/>
    <path d={`M-12 ${-h-8}v-7m-3 3h7`} stroke="#acbfbe" strokeWidth="1"/>
    {levels.map((count,j)=>{
      const y=-21-(j+1)*pitch;
      const cols=Math.min(count,Math.max(2,Math.floor(front/7)));
      const cell=(front-14)/cols;
      const w=Math.min(cell*.73,pitch*(cornice?.79:1.1));
      const wh=pitch*.68;
      return <g key={j}>
        <path d={`M${x-side+4} ${y-2}h${side*.43}v${wh}h${-side*.43}Z`} fill="#3b5d70"/>
        {Array.from({length:cols},(_,k)=>{
          const tone=(j*3+k*7+index*2+count)%11;
          const color=tone<3?'#ffd594':tone<6?accent:tone<8?'#6c8ca0':'#284057';
          return <g key={k} transform={'translate('+(x+7+(k+.5)*cell-w/2)+' '+(y+pitch*.12)+')'}>
            <rect width={w} height={wh} rx={cornice?w*.22:.6} fill={color}/>
            <path d={`M${w/2} 0v${wh}M0 ${wh*.37}h${w}`} stroke="#162b42" strokeWidth=".65"/>
          </g>
        })}
        <rect x={x+1} y={y+pitch-1} width={front-2} height={cornice?2:1} fill="#527182"/>
        {j%2===index%2&&<path d={`M${x-1} ${y+pitch-3}h${front*.27}v3h${-front*.27}Z`} fill="#719a9c"/>}
      </g>
    })}
    <rect x={x} y="-20" width={front} height="20" fill="#203a4a"/>
    <path d="M-10 0V-9Q-10-14 0-18Q10-14 10-9V0Z" fill="#f8cb81" stroke="#d6a568" strokeWidth="2"/>
    <path d="M0-18V0M-10-8H10M-7-13L0-7L7-13M-6 0V-8M6 0V-8" stroke="#446668" strokeWidth="1.1" fill="none"/>
    {[-1,1].map(k=><rect key={k} x={k*front*.32-5} y="-14" width="10" height="8" rx="1" fill={accent}/>)}
    <path d="M-15 0H15L21 5H-21Z" fill="#7b9690"/>
  </g>
}

export function BuildingPortrait({building,enter}:{building:Address;enter:()=>void}){
  const id=useId();
  const blocks=structure(building.units);
  const counts=blocks.map(b=>b.length);
  const tallest=Math.max(0,...counts),lowest=counts.length?Math.min(...counts):0;
  const floors=lowest===tallest?fa(tallest):fa(lowest)+' تا '+fa(tallest);
  return <button className="buildingLink" onClick={enter}>
    <svg viewBox="0 0 360 224" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id+'sky'} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#102037"/><stop offset=".64" stopColor="#245569"/><stop offset="1" stopColor="#94a393"/>
        </linearGradient>
        <linearGradient id={id+'ground'} x1="0" x2="0" y1="0" y2="1"><stop stopColor="#193c47"/><stop offset="1" stopColor="#102234"/></linearGradient>
      </defs>
      <rect width="360" height="224" fill={'url(#'+id+'sky)'}/>
      <circle cx="47" cy="39" r="33" fill="#ffd58c" opacity=".06"/>
      <circle cx="47" cy="39" r="20" fill="#ffd58c" opacity=".1"/>
      <circle cx="47" cy="39" r="13" fill="#ffe3a5"/>
      {[19,81,113,211,235,289,317,339].map(v=><circle key={v} cx={v} cy={12+v*17%66} r=".95" fill="#f4ddb0"/>)}
      <path fill="#437381" d="M0 160L55 119L86 142L124 111L191 153L274 98L360 150V195H0Z"/>
      <path fill="#1c4857" d="M0 144L77 168L188 134L232 169L314 123L360 153V200H0Z"/>
      <rect y="187" width="360" height="37" fill={'url(#'+id+'ground)'}/>
      <ellipse cx="180" cy="196" rx="155" ry="8" fill="#061826" opacity=".55"/>
      {blocks.map((levels,i)=><Residence key={i} levels={levels} index={i} total={blocks.length} tallest={tallest}/>)}
      {[14,30,45,316,332,346].map((v,i)=><g key={v} transform={'translate('+v+' '+(195+i%3*3)+')'}>
        <path d="M0 0V-24" stroke="#132736" strokeWidth="3"/>
        <path d={`M0-7 Q-17-5 0 ${-34-(i*17)%31} Q17-5 0-7Z`} fill={i%2?'#125655':'#0c3640'} stroke="#346660" strokeWidth=".65"/>
      </g>)}
      <path d="M20 210H340M110 217H250" stroke="#7db6af" strokeOpacity=".3" strokeLinecap="round"/>
    </svg>
    <strong>{building.name}</strong>
    <span className="buildingNumbers"><span>{fa(blocks.length)} بلوک</span><span>{floors} طبقه</span><span>{fa(building.units.length)} واحد</span></span>
  </button>;
}
