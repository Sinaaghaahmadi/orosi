import 'reflect-metadata';
import { describe,it,expect,vi,afterEach } from 'vitest';
import { randomBytes,scryptSync } from 'node:crypto';
import type { Request,Response } from 'express';
import type { ExecutionContext } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { LoginController,PlatformController,PlatformGuard } from './platform.controller.js';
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
  it.runIf(process.env.CI==='true' && !!process.env.DATABASE_URL)('login, overview, session rotation and logout on CI PostgreSQL',async()=>{
    const db=new PrismaService();
    const user=randomBytes(16).toString('hex'),password=randomBytes(30).toString('hex');
    vi.stubEnv('PLATFORM_USER',user);
    vi.stubEnv('PLATFORM_HASH',user+':'+scryptSync(password,user,32).toString('hex'));
    const req={ip:user,get:()=> '1',cookies:{} as Record<string,string>} as unknown as Request;
    const res={cookie:(k:string,v:string)=>{req.cookies[k]=v},clearCookie:()=>{}} as unknown as Response;
    const ctx={switchToHttp:()=>({getRequest:()=>req})} as unknown as ExecutionContext;
    const auth=new LoginController(db),guard=new PlatformGuard(db),desk=new PlatformController(db,new AuditService(db));
    try{
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({status:401});
      await expect(auth.login(req,{username:user,password:'incorrect'},res)).rejects.toMatchObject({status:401});
      await auth.login(req,{username:user,password},res);
      expect(await guard.canActivate(ctx)).toBe(true);
      const result=await desk.overview();
      expect(result.people).toBeInstanceOf(Array);
      const b=await db.building.create({data:{name:'Platform QA',slug:'qa-'+user}});
      const u=await db.unit.create({data:{buildingId:b.id,number:'101',floor:1,areaM2:'95.50'}});
      await db.unit.create({data:{buildingId:b.id,number:'102',floor:1,areaM2:'70'}});
      const patch={buildingId:b.id,id:u.id,number:'201',floor:2,block:'B',areaM2:'120.75',version:JSON.stringify(['101',1,null,'95.5'])};
      await expect(desk.updateUnit({...patch,number:'102'})).rejects.toMatchObject({status:409});
      await desk.updateUnit(patch);
      await expect(desk.updateUnit(patch)).rejects.toMatchObject({status:409});
      const saved=await db.unit.findUniqueOrThrow({where:{id:u.id}});
      expect([saved.number,saved.floor,saved.block,String(saved.areaM2)]).toEqual(['201',2,'B','120.75']);
      const plan={id:b.id,tier:'TALAR',state:'active',until:'2030-01-01',revision:0};
      await desk.updatePlan(plan);
      await expect(desk.updatePlan(plan)).rejects.toMatchObject({status:409});
      await desk.updatePlan({...plan,state:'paused',revision:1});
      const detail=await desk.building({id:b.id});
      expect(detail.plan?.state).toBe('paused');
      expect(detail.events.filter(e=>e.title==='platform.plan')).toHaveLength(2);
      expect(detail.events.filter(e=>e.title==='platform.unit')).toHaveLength(1);
      vi.stubEnv('PLATFORM_USER','rotated');
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({status:401});
      vi.stubEnv('PLATFORM_USER',user);
      await desk.logout(req,res);
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({status:401});
    }finally{await db.$disconnect()}
  });
});
