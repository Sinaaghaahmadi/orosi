import 'reflect-metadata';
import {sha256} from '../common/hash.js';
import { describe,it,expect,vi,afterEach } from 'vitest';
import { randomBytes,scryptSync } from 'node:crypto';
import type { Request,Response } from 'express';
import type { ExecutionContext } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { DeviceController,LoginController,PlatformController,PlatformGuard } from './platform.controller.js';
import { SmsService } from './sms.service.js';

afterEach(()=>vi.unstubAllEnvs());
describe('Platform isolation',()=>{
  it('does not send SMS by default',async()=>{
    vi.stubEnv('KAVENEGAR_ENABLED','false');
    expect(await new SmsService().notify('test','test')).toBe(false);
  });
  it('does not accept regular resident requests',async()=>{
    const ctx={switchToHttp:()=>({getRequest:()=>({get:()=>undefined})})} as unknown as ExecutionContext;
    await expect(new PlatformGuard({} as PrismaService).canActivate(ctx)).rejects.toMatchObject({status:401});
  });
  it('uses the authenticated name after rotation, independent of bootstrap settings',async()=>{
    vi.stubEnv('PLATFORM_USER','bootstrap');
    const req={get:()=> '1',cookies:{}} as unknown as Request;
    const ctx={switchToHttp:()=>({getRequest:()=>req})} as unknown as ExecutionContext;
    const db={
      platformCredential:{findUnique:async()=>({username:'current',digest:'digest'})},
      platformAccess:{findUnique:async()=>({scope:sha256(JSON.stringify(['current','digest'])),expires:new Date(Date.now()+60000)})},
      $transaction:async (run:(tx:unknown)=>unknown)=>run({building:{updateMany:async()=>({count:1})}}),
    } as unknown as PrismaService;
    const record=vi.fn();
    await new PlatformGuard(db).canActivate(ctx);
    const desk=new PlatformController(db,{record} as unknown as AuditService);
    await desk.edit(req,{type:'building',id:'b',previous:'old',name:'new'});
    expect(record).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({
      payload:expect.objectContaining({operatorId:'platform:1',operator:'current'}),
    }));
  });
  it('does not query a disabled platform financial report',()=>{
    vi.stubEnv('FINANCE_V2','false');
    const desk=new PlatformController({} as PrismaService,{} as AuditService);
    expect(()=>desk.finance({id:'b'})).toThrow('Not Found');
  });
  it.runIf(process.env.CI==='true' && !!process.env.DATABASE_URL)('login, overview, session rotation and logout on CI PostgreSQL',async()=>{
    const db=new PrismaService();
    const user=randomBytes(16).toString('hex'),password=randomBytes(30).toString('hex');
    vi.stubEnv('PLATFORM_USER',user);
    vi.stubEnv('PLATFORM_HASH',user+':'+scryptSync(password,user,32).toString('hex'));
    const req={ip:user,get:()=> '1',cookies:{} as Record<string,string>} as unknown as Request;
    const retry=vi.fn();
    const res={setHeader:retry,cookie:(k:string,v:string)=>{req.cookies[k]=v},clearCookie:()=>{}} as unknown as Response;
    const ctx={switchToHttp:()=>({getRequest:()=>req})} as unknown as ExecutionContext;
    const auth=new LoginController(db),guard=new PlatformGuard(db),desk=new PlatformController(db,new AuditService(db));
    try{
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({status:401});
      await expect(auth.login(req,{username:user,password:'incorrect'},res)).rejects.toMatchObject({status:401});
      await auth.login(req,{username:user,password},res);
      expect(await guard.canActivate(ctx)).toBe(true);
      for(let i=0;i<6;i++)await auth.login(req,{username:user,password},res);
      const result=await desk.overview();
      expect(result.people).toBeInstanceOf(Array);
      const b=await db.building.create({data:{name:'Platform QA',slug:'qa-'+user}});
      const u=await db.unit.create({data:{buildingId:b.id,number:'101',floor:1,areaM2:'95.50'}});
      await db.unit.create({data:{buildingId:b.id,number:'102',floor:1,areaM2:'70'}});
      const patch={buildingId:b.id,id:u.id,number:'201',floor:2,block:'B',areaM2:'120.75',version:JSON.stringify(['101',1,null,'95.5'])};
      await expect(desk.updateUnit(req,{...patch,number:'102'})).rejects.toMatchObject({status:409});
      await desk.updateUnit(req,patch);
      await expect(desk.updateUnit(req,patch)).rejects.toMatchObject({status:409});
      const saved=await db.unit.findUniqueOrThrow({where:{id:u.id}});
      expect([saved.number,saved.floor,saved.block,String(saved.areaM2)]).toEqual(['201',2,'B','120.75']);
      const plan={id:b.id,tier:'TALAR',state:'active',until:'2030-01-01',revision:0};
      await desk.updatePlan(req,plan);
      await expect(desk.updatePlan(req,plan)).rejects.toMatchObject({status:409});
      await desk.updatePlan(req,{...plan,state:'paused',revision:1});
      const detail=await desk.building({id:b.id});
      expect(detail.plan?.state).toBe('paused');
      expect(detail.events.filter(e=>e.title==='platform.plan')).toHaveLength(2);
      expect(detail.events.filter(e=>e.title==='platform.unit')).toHaveLength(1);
      const dueDate=new Date(Date.now()-86400000);
      const issuedAt=new Date(+dueDate-86400000);
      const period=await db.fiscalPeriod.create({data:{buildingId:b.id,year:1403,month:1,publishedAt:issuedAt}});
      await db.statement.create({data:{buildingId:b.id,periodId:period.id,unitId:u.id,amountRial:100,dueDate,issuedAt,lines:[],hash:user}});
      for (const seq of [1,2]) {
        await db.journalEntry.create({data:{
          buildingId:b.id,periodId:period.id,seq,kind:'CHARGE',memo:'test',hash:user+seq,
          createdAt:new Date(+dueDate+(seq===1?0:1000)),
          lines:{create:[
            {fund:'OPERATING',account:'receivable',unitId:u.id,debitRial:100},
            {fund:'OPERATING',account:'charges',creditRial:100},
          ]},
        }});
      }
      expect((await desk.overview()).billState[u.id]).toBe('OVERDUE');
      const unitBills=(await desk.pulse()).bills.filter(bill=>bill.unitId===u.id);
      expect(unitBills).toHaveLength(1);
      expect(unitBills[0]).toMatchObject({balance:'100',amountRial:'100'});
      vi.stubEnv('PLATFORM_USER','rotated');
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({status:401});
      vi.stubEnv('PLATFORM_USER',user);
      const fixed=vi.spyOn(Date,'now').mockReturnValue(Date.now());
      try{
        for(let i=0;i<5;i++)await expect(auth.login(req,{username:user,password:'wrong'},res)).rejects.toMatchObject({status:401});
        await expect(auth.login(req,{username:user,password},res)).rejects.toMatchObject({status:429});
        expect(retry).toHaveBeenCalledWith('Retry-After',expect.any(String));
        const changed=randomBytes(16).toString('hex');
        vi.stubEnv('PLATFORM_USER',changed);
        await auth.login(req,{username:changed,password},res);
        vi.stubEnv('PLATFORM_USER',user);
        fixed.mockReturnValue(Date.now()+600000);
        await auth.login(req,{username:user,password},res);
      }finally{fixed.mockRestore()}
      await desk.logout(req,res);
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({status:401});
    }finally{await db.$disconnect()}
  });
});

it('checks push status for the signed-in user and their exact device without changing subscriptions', async () => {
  const findFirst = vi.fn().mockResolvedValueOnce({ userId: 'resident' }).mockResolvedValueOnce(null);
  const devices = new DeviceController({ pushDevice: { findFirst } } as unknown as PrismaService);
  const user = { id: 'resident', phone: '', displayName: null, locale: 'fa' };
  const endpoint = 'https://fcm.googleapis.com/fcm/send/test';
  await expect(devices.status(user, { endpoint })).resolves.toEqual({ active: true });
  await expect(devices.status({ ...user, id: 'other' }, { endpoint })).resolves.toEqual({ active: false });
  expect(findFirst).toHaveBeenLastCalledWith({ where: { endpoint, userId: 'other' }, select: { userId: true } });
  await expect(devices.status(user, { endpoint: '' })).rejects.toMatchObject({ status: 400 });
});
