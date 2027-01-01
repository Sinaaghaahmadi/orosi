import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { randomBytes,scryptSync } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { LoginController,PlatformController,PlatformGuard } from '../src/auth/platform.controller.js';
import type { Request,Response } from 'express';
import type { ExecutionContext } from '@nestjs/common';
if(process.env.VERCEL_ENV!=='preview'||process.env.PLATFORM_QA!=='isolated')throw Error('QA only');
assert(process.env.PLATFORM_HASH && process.env.PLATFORM_USER);
// Ephemeral test credentials inside this process, never deployed.
const password=randomBytes(32).toString('hex');
const salt=randomBytes(16).toString('hex');
process.env.PLATFORM_HASH=salt+':'+scryptSync(password,salt,32).toString('hex');
const db=new PrismaService();
const req={ip:salt,get:()=> '1',cookies:{} as Record<string,string>} as unknown as Request;
const res={cookie:(k:string,v:string)=>{req.cookies[k]=v},clearCookie:()=>{}} as unknown as Response;
const ctx={switchToHttp:()=>({getRequest:()=>req})} as unknown as ExecutionContext;
const auth=new LoginController(db),guard=new PlatformGuard(db),desk=new PlatformController(db,new AuditService(db));
try{
  assert(auth.desk().includes('areaM2'));
  assert(auth.desk().includes('platform')||auth.desk().includes('اُرُسی'));
  await assert.rejects(guard.canActivate(ctx));
  const configured=await db.platformCredential.count();
  if(!configured){
  await auth.login(req,{username:process.env.PLATFORM_USER,password},res);
  assert(await guard.canActivate(ctx));
  }
  const d=await desk.overview();
  const units=d.buildings.map(b=>b.units.length).sort((a,b)=>a-b);
  assert.deepEqual(units,[24,64,80,112,500]);
  assert(d.push && d.analytics && d.balances.length>0);
  console.log('QA overview verified',units.join('/'),d.people.length,'accounts',d.balances.length,'funds');
  for(const building of d.buildings){
    const detail=await desk.building({id:building.id});
    const ids=new Set(building.units.map(u=>u.id));
    assert(detail.events.every(e=>!e.unit||ids.has(e.unit)));
    assert(detail.statements.every(e=>ids.has(e.unitId)));
    assert(detail.debts.every(e=>e.unit&&ids.has(e.unit)));
    const reconstructed=new Map<string,bigint>();
    for(const e of detail.events){
      if(e.kind!=='گردش واحد'||!e.unit||!e.amount)continue;
      assert(BigInt(e.amount)>BigInt(0));
      reconstructed.set(e.unit,(reconstructed.get(e.unit)??BigInt(0))+(e.status==='بدهکار'?BigInt(e.amount):-BigInt(e.amount)));
    }
    for(const debt of detail.debts)assert.equal(reconstructed.get(debt.unit!),BigInt(debt.amount));
    const u=building.units[0];
    const payload={buildingId:building.id,id:u.id,number:u.number,block:u.block,floor:u.floor,areaM2:String(u.areaM2),version:JSON.stringify([u.number,u.floor,u.block,String(u.areaM2)])};
    await assert.rejects(desk.updateUnit(req,{...payload,areaM2:'0'}),{status:400});
    await assert.rejects(desk.updateUnit(req,{...payload,version:'stale'}),{status:409});
    await assert.rejects(desk.updateUnit(req,{...payload,buildingId:'not-this-building'}),{status:409});
    console.log('QA building',ids.size,'units',detail.events.length,'events',detail.statements.length,'statements',detail.debts.length,'balances');
  }
  if(!configured)await desk.logout(req,res);
  await assert.rejects(guard.canActivate(ctx));
}finally{await db.$disconnect()}
