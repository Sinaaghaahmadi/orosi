import { qaPage } from './qa-page.js';
import { normalizePhone } from '../common/phone.js';
import { Prisma } from '../generated/prisma/client.js';
import { BadRequestException, Body, CanActivate, Controller, ExecutionContext, Get, HttpException, Injectable, Post, Req, Res, UnauthorizedException, UseGuards, Header } from '@nestjs/common';
import { randomBytes, scrypt, timingSafeEqual, createPrivateKey, sign } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { sha256 } from '../common/hash.js';
import { CurrentUser, Public } from './decorators.js';
import type { SessionUser } from './auth.service.js';

const qa=process.env.VERCEL_ENV==='preview' && process.env.PLATFORM_QA==='isolated';
const prefix=qa?Prisma.sql`"orosi_qa_26".`:Prisma.empty;
const cookie = 'orosi_platform';
const options = { httpOnly:true, secure: process.env.NODE_ENV === 'production', sameSite:'strict' as const, path:'/' };
const signature = () => sha256(JSON.stringify([process.env.PLATFORM_USER,process.env.PLATFORM_HASH]));
const sessionId = (req:Request) => sha256(String(req.cookies?.[cookie] || ''));
function check(req:Request) {
  if(req.get('x-orosi-platform') !== '1') throw new UnauthorizedException();
}
@Public()
@Controller('platform')
export class LoginController {
  constructor(private db:PrismaService){}
  @Get('desk')
  @Header('Content-Type','text/html; charset=utf-8')
  @Header('Cache-Control','no-store')
  desk(){
    if(!qa||!qaPage)throw new HttpException('Not Found',404);
    return qaPage;
  }
  @Post('login')
  async login(@Req() req:Request,@Body() b:{username:string; password:string},@Res({passthrough:true}) res:Response){
    check(req);
    const [salt,hash] = (process.env.PLATFORM_HASH || '').split(':');
    if(!process.env.PLATFORM_USER || !salt || !hash || !/^[a-f0-9]{64}$/.test(hash)) throw new HttpException('حساب مدیر کل روی سرور تنظیم نشده است',503);
    if(typeof b?.password !== 'string' || b.password.length>256) throw new UnauthorizedException();
    const now=Date.now();
    const key='limit:'+sha256(req.ip || 'local')+':'+Math.floor(now/600000);
    await this.db.platformAccess.deleteMany({where:{expires:{lt:new Date()}}});
    const attempts=await this.db.$queryRaw<Array<{scope:string}>>`
      INSERT INTO ${prefix}"PlatformAccess" ("id","scope","expires") VALUES (${key},'1',${new Date(now+600000)})
      ON CONFLICT ("id") DO UPDATE SET "scope"=(("PlatformAccess"."scope")::int+1)::text RETURNING "scope"`;
    if(!attempts.length || Number(attempts[0]?.scope)>5) throw new HttpException('کمی بعد دوباره تلاش کنید',429);
    const actual=await promisify(scrypt)(b.password,salt,32) as Buffer;
    if(!timingSafeEqual(actual,Buffer.from(hash,'hex')) || b.username!==process.env.PLATFORM_USER) throw new UnauthorizedException('نام کاربری یا گذرواژه صحیح نیست');
    const raw=randomBytes(32).toString('hex');
    await this.db.platformAccess.create({data:{id:sha256(raw),scope:signature(),expires:new Date(now+3600000)}});
    res.cookie(cookie,raw,{...options,maxAge:3600000});
    return {ok:true};
  }
}

@Injectable()
export class PlatformGuard implements CanActivate {
  constructor(private db:PrismaService){}
  async canActivate(ctx:ExecutionContext){
    const req=ctx.switchToHttp().getRequest<Request>();
    check(req);
    const row=await this.db.platformAccess.findUnique({where:{id:sessionId(req)}});
    if(!row || row.expires<=new Date() || row.scope!==signature()) throw new UnauthorizedException();
    return true;
  }
}

@Public()
@UseGuards(PlatformGuard)
@Controller('platform')
export class PlatformController {
  constructor(private db:PrismaService,private audit:AuditService){}
  @Post('logout')
  async logout(@Req() req:Request,@Res({passthrough:true}) res:Response){
    await this.db.platformAccess.deleteMany({where:{id:sessionId(req)}});
    res.clearCookie(cookie,options);
    return {ok:true};
  }
  @Get('overview')
  @Header('Cache-Control','private, no-store')
  async overview(){
    const start=Date.now();
    const since=new Date(start-30*86400000);
    const [buildings,people,balances,events,activity,devices,contacts]=await Promise.all([
      this.db.building.findMany({select:{id:true,name:true,createdAt:true,units:{select:{number:true,floor:true,block:true,areaM2:true}}},orderBy:{name:'asc'}}),
      this.db.user.findMany({select:{id:true,phone:true,displayName:true,lastSeenAt:true,createdAt:true,memberships:{select:{buildingId:true,role:true,unit:{select:{number:true}}}}},orderBy:{createdAt:'desc'}}),
      this.db.$queryRaw<Array<{id:string;fund:string;amount:string}>>`SELECT e."buildingId" AS id,l.fund::text AS fund,SUM(l."debitRial"-l."creditRial")::text AS amount FROM ${prefix}"JournalLine" l JOIN ${prefix}"JournalEntry" e ON e.id=l."entryId" WHERE l.account='bank' GROUP BY e."buildingId",l.fund`,
      this.db.loginPoint.findMany({where:{createdAt:{gte:since}},select:{userId:true,region:true,createdAt:true},orderBy:{createdAt:'desc'}}),
      this.db.auditEvent.groupBy({by:['buildingId','action'],where:{createdAt:{gte:since}},_count:true}),
      this.db.pushDevice.count(),this.db.directoryContact.findMany()
    ]);
    const directory=new Map(contacts.map(c=>[c.userId,c.phone]));
    return {buildings,people:people.map(u=>({...u,contact:directory.get(u.id)??u.phone})),balances,events,activity,devices,ms:Date.now()-start,analytics:process.env.PLATFORM_ANALYTICS==='true',push:!!process.env.VAPID_PRIVATE && !!process.env.VAPID_PUBLIC && !!process.env.VAPID_CONTACT};
  }
  @Post('edit')
  async edit(@Body() b:{id:string;type:string;name:string;previous:string|null}){
    if(!b?.id || typeof b.id!=='string'||typeof b.name!=='string'|| !b.name.trim() || b.name.length>100 || !['building','user'].includes(b.type) || !(b.previous===null||typeof b.previous==='string')) throw new BadRequestException();
    return this.db.$transaction(async tx=>{
      const name=b.name.trim();
      const result=b.type==='building'?await tx.building.updateMany({where:{id:b.id,name:b.previous??''},data:{name}}):await tx.user.updateMany({where:{id:b.id,displayName:b.previous},data:{displayName:name}});
      if(!result.count) throw new HttpException('داده تغییر کرده است. تازه‌سازی کنید',409);
      await this.audit.record(tx,{action:'platform.rename',targetType:b.type,targetId:b.id,payload:{operator:process.env.PLATFORM_USER!,before:b.previous,after:name}});
      return result;
    });
  }
  @Post('contact')
  async contact(@Body() b:{id:string;phone:string;previous:string}){
    if(typeof b?.id!=='string'||typeof b.phone!=='string'||typeof b.previous!=='string')throw new BadRequestException();
    const phone=normalizePhone(b.phone);
    return this.db.$transaction(async tx=>{
      const u=await tx.user.findUniqueOrThrow({where:{id:b.id}});
      const where={userId:u.id};
      const old=await tx.directoryContact.findUnique({where});
      if((old?.phone??u.phone)!==b.previous)throw new HttpException('اطلاعات تغییر کرده است',409);
      await tx.directoryContact.upsert({where,update:{phone},create:{...where,phone}});
      await this.audit.record(tx,{targetType:'user',targetId:u.id,action:'platform.contact',payload:{operator:process.env.PLATFORM_USER!}});
      return {ok:true};
    },{isolationLevel:'Serializable'});
  }
  @Post('notify')
  async notify(@Body() b:{userId:string;buildingId:string;title:string}){
    if(typeof b?.userId!=='string'||typeof b.buildingId!=='string'||typeof b.title!=='string'||!b.title.trim()||b.title.length>120) throw new BadRequestException();
    const where={userId:b.userId,buildingId:b.buildingId};
    if(!await this.db.membership.findFirst({where})) throw new BadRequestException();
    const devices=await this.db.pushDevice.findMany({where:{userId:b.userId}});
    const note=await this.db.$transaction(async tx=>{
      const n=await tx.notification.create({data:{...where,title:b.title.trim(),kind:'platform'}});
      await this.audit.record(tx,{action:'platform.notify',buildingId:b.buildingId,targetType:'notification',targetId:n.id,payload:{operator:process.env.PLATFORM_USER!}});
      return n;
    });
    const delivered=await Promise.allSettled(devices.map(async ({endpoint})=>{
      const result=await wake(endpoint);
      if(result.status===410 || result.status===404) await this.db.pushDevice.deleteMany({where:{endpoint,userId:b.userId}});
      return result.ok;
    }));
    return {id:note.id,accepted:delivered.filter(x=>x.status==='fulfilled' && x.value).length};
  }
}
function validateEndpoint(endpoint:string){
  if(typeof endpoint!=='string'||endpoint.length>2048||!/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)\/[a-zA-Z0-9_:/%.=-]+$/.test(endpoint)) throw new BadRequestException('سرویس پوش پشتیبانی نمی‌شود');
}
// Empty Web Push wake-up: never put private content on a lock screen.
async function wake(endpoint:string){
  validateEndpoint(endpoint);
  const {VAPID_PRIVATE:d,VAPID_PUBLIC:k,VAPID_CONTACT:sub}=process.env;
  if(!d||!k||!sub) throw new Error('Push disabled');
  const pub=Buffer.from(k,'base64url');
  const key=createPrivateKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:pub.subarray(1,33).toString('base64url'),y:pub.subarray(33).toString('base64url'),d}});
  const encode=(v:object)=>Buffer.from(JSON.stringify(v)).toString('base64url');
  const msg=encode({typ:'JWT',alg:'ES256'})+'.'+encode({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub});
  const jwt=msg+'.'+sign('sha256',Buffer.from(msg),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
  return fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),headers:{TTL:'300',Authorization:'vapid t='+jwt+', k='+k,'Content-Length':'0'}});
}

@Controller('devices')
export class DeviceController {
  constructor(private db:PrismaService){}
  @Get('key')
  key(){return {key:process.env.VAPID_PRIVATE && process.env.VAPID_CONTACT ? process.env.VAPID_PUBLIC : null};}
  @Post('register')
  async register(@CurrentUser() user:SessionUser,@Body() b:{endpoint:string;remove?:boolean}){
    validateEndpoint(b?.endpoint);
    const endpoint=b.endpoint,userId=user.id;
    if(b.remove) return this.db.pushDevice.deleteMany({where:{endpoint,userId}});
    await this.db.pushDevice.upsert({where:{endpoint},create:{endpoint,userId},update:{userId}});
    return {ok:true};
  }
}
