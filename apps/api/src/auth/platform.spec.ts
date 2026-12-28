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
      vi.stubEnv('PLATFORM_USER','rotated');
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({status:401});
      vi.stubEnv('PLATFORM_USER',user);
      await desk.logout(req,res);
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({status:401});
    }finally{await db.$disconnect()}
  });
});
