import 'reflect-metadata';
import {expect,it} from 'vitest';
import {calculate,methods,type Plan} from './allocation.js';
const units=Array.from({length:500},(_,i)=>({id:String(i),number:String(i),block:'A',areaM2:String(50+i%70)}));
const dto:Plan={year:1405,month:10,dueDay:15,operatingTotalRial:'123456789010',reservePerUnitRial:'3000',
 shares:units.map((u,i)=>({unitId:u.id,count:i%5,owner:27,reserveOwner:100}))};
for(const method of methods)it('reconciles 500 units and both parties using '+method,()=>{
  const result=calculate(units,{...dto,method});
  expect(result.rows.reduce((n,r)=>n+BigInt(r.amountRial),0n)).toBe(123458289010n);
  for(const row of result.rows){
    expect(BigInt(row.operatingSplit!.owner)+BigInt(row.operatingSplit!.tenant)).toBe(BigInt(row.operating));
    expect(row.reserveSplit!.tenant).toBe('0');
  }
});
it('rejects duplicates, missing weights and foreign units',()=>{
  for(const ids of [['0','0'],['foreign'],[]])expect(()=>calculate(units,{...dto,shares:ids.map(unitId=>({unitId}))})).toThrow();
  expect(()=>calculate(units,{...dto,method:'people',shares:[{unitId:'0',count:0}]})).toThrow();
});
it('splits by selected group only and distributes whole tomans',()=>{
  const result=calculate(units,{...dto,operatingTotalRial:'1000',method:'mixed',areaPercent:50,shares:[{unitId:'0',count:1},{unitId:'1',count:3}]});
  expect(result.rows.map(r=>r.operating)).toEqual(['360','640']);
});
