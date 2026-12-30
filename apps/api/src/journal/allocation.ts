import { BadRequestException } from '@nestjs/common';
import { allocateByWeight, parseRial } from '../common/money.js';
import { sha256 } from '../common/hash.js';

export const methods = ['area','equal','people','parking','mixed'] as const;
export type Plan = {
  year:number; month:number; dueDay:number; operatingTotalRial:string; reservePerUnitRial:string;
  method?:typeof methods[number]; areaPercent?:number; previewId?:string;
  shares?:{unitId:string; count?:number; owner?:number; reserveOwner?:number}[];
};
type Unit = {id:string; number:string; block:string|null; areaM2:{toString():string}};
const invalid = (message:string):never => { throw new BadRequestException(message); };
export function calculate(units:Unit[], dto:Plan) {
  const method = dto.method ?? 'area';
  const total = parseRial(dto.operatingTotalRial), reserve = parseRial(dto.reservePerUnitRial);
  if (total < 0n || reserve < 0n || total % 10n || reserve % 10n || total + reserve === 0n)
    invalid('مبلغ‌ها باید تومان کامل و جمع شارژ مثبت باشد');
  const input = new Map(dto.shares?.map(x=>[x.unitId,x]));
  const selected = units.filter(u=>!dto.shares || input.has(u.id));
  if (!selected.length || (dto.shares && selected.length !== dto.shares.length))
    invalid('فهرست واحدها خالی، تکراری یا متعلق به ساختمان دیگری است');
  const area = selected.map(u=>BigInt(Math.round(Number(u.areaM2.toString())*100)));
  const counts = selected.map(u=>BigInt(input.get(u.id)?.count ?? 0));
  const pct = dto.areaPercent ?? 50;
  const areaPart = method==='mixed' ? total/10n*BigInt(pct)/100n : 0n;
  const weighted = (amount:bigint, weights:bigint[]) => {
    if (!amount) return weights.map(()=>0n);
    if (!weights.some(w=>w>0n)) invalid('مجموع وزن‌ها صفر است. تعداد نفر یا پارکینگ را بررسی کنید.');
    return allocateByWeight(amount, weights);
  };
  const first = weighted(areaPart,area);
  const second = weighted(total/10n-areaPart,method==='equal'?area.map(()=>1n):method==='area'?area:counts);
  const rows = selected.map((u,i)=>{
    const rule = input.get(u.id);
    const op = (first[i]+second[i])*10n;
    const basis = method==='equal'?'مساوی':method==='area'?u.areaM2.toString()+' متر مربع':method==='parking'?counts[i]+' پارکینگ':method==='people'?counts[i]+' نفر':
      pct+'٪ متراژ ('+u.areaM2.toString()+' متر مربع) و '+(100-pct)+'٪ نفرات ('+counts[i]+' نفر)';
    const split = (amount:bigint,percent?:number) => {
      if(percent==null) return null;
      const owner=amount/10n*BigInt(percent)/100n*10n;
      return {percent,owner:String(owner),tenant:String(amount-owner)};
    };
    return {unitId:u.id,number:u.number,block:u.block,basis,operating:String(op),reserve:String(reserve),
      operatingSplit:split(op,rule?.owner),reserveSplit:split(reserve,rule?.reserveOwner),amountRial:String(op+reserve)};
  });
  const grand = total + reserve*BigInt(rows.length);
  if (grand.toString().length>24) invalid('جمع شارژ بیش از ظرفیت دفتر است');
  return {rows, total:String(grand),previewId:sha256(JSON.stringify([dto.year,dto.month,dto.dueDay,method,rows]))};
}
export type AllocationRow = ReturnType<typeof calculate>['rows'][number];
