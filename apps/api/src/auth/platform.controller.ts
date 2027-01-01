import {BANDS} from '../expenses/expenses.service.js';
import {financeReport} from '../dues/report.js';
import { qaPage } from './qa-page.js';
import { normalizePhone } from '../common/phone.js';
import { Prisma } from '../generated/prisma/client.js';
import { BadRequestException, Body, CanActivate, Controller, ExecutionContext, Get, HttpException, Injectable, Post, Req, Res, UnauthorizedException, UseGuards, Header } from '@nestjs/common';
import { createHmac, randomBytes, scrypt, timingSafeEqual, createPrivateKey, sign } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { sha256 } from '../common/hash.js';
import { CurrentUser, Public } from './decorators.js';
import type { SessionUser } from './auth.service.js';

const qa=process.env.VERCEL_ENV==='preview' && process.env.PLATFORM_QA==='isolated';
const platformFinanceEnabled = () => process.env.FINANCE_V2 === undefined ? qa : process.env.FINANCE_V2 === 'true';
const operators = new WeakMap<Request, string>();
function auditOperator(req: Request) {
  const operator = operators.get(req);
  if (!operator) throw new UnauthorizedException();
  // The platform has a single credential with a stable primary key, even after a rename.
  return {operatorId: 'platform:1', operator};
}
const prefix=qa&&process.env.OROSI_LAB!=='yes'?Prisma.sql`"orosi_qa_26".`:Prisma.empty;
const cookie = 'orosi_platform';
const options = { httpOnly:true, secure: process.env.NODE_ENV === 'production', sameSite:'strict' as const, path:'/' };
async function identity(db:PrismaService){
  const row=await db.platformCredential.findUnique({where:{id:1}});
  const username=row?.username??process.env.PLATFORM_USER;
  const digest=row?.digest??process.env.PLATFORM_HASH;
  return {username,digest,configured:!!row,scope:sha256(JSON.stringify([username,digest]))};
}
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
    const account=await identity(this.db);
    const [salt,hash] = (account.digest || '').split(':');
    if(!account.username || !salt || !hash || !/^[a-f0-9]{64}$/.test(hash)) throw new HttpException('حساب مدیر کل روی سرور تنظیم نشده است',503);
    if(typeof b?.password !== 'string' || b.password.length>256) throw new UnauthorizedException();
    const now=Date.now();
    const bucket=Math.floor(now/600000);
    const reset=(bucket+1)*600000;
    // Reserve an attempt before scrypt so concurrent requests cannot bypass the cap.
    const key='limit:'+sha256(JSON.stringify([account.scope,req.ip||'local']))+':'+bucket;
    await this.db.platformAccess.deleteMany({where:{expires:{lt:new Date()}}});
    const attempts=await this.db.$queryRaw<Array<{scope:string}>>`
      INSERT INTO ${prefix}"PlatformAccess" ("id","scope","expires") VALUES (${key},'1',${new Date(reset)})
      ON CONFLICT ("id") DO UPDATE SET "scope"=(("PlatformAccess"."scope")::int+1)::text RETURNING "scope"`;
    if(!attempts.length || Number(attempts[0]?.scope)>5){
      const seconds=Math.max(1,Math.ceil((reset-Date.now())/1000));
      res.setHeader('Retry-After',String(seconds));
      const time=new Date(reset).toLocaleTimeString('fa-IR',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit',hour12:false});
      throw new HttpException('تعداد تلاش‌ها بیش از حد مجاز است. از ساعت '+time+' به وقت تهران دوباره تلاش کنید.',429);
    }
    const actual=await promisify(scrypt)(b.password,salt,32) as Buffer;
    if(!timingSafeEqual(actual,Buffer.from(hash,'hex')) || (typeof b.username!=='string'||b.username.trim()!==account.username)) throw new UnauthorizedException('نام کاربری یا گذرواژه صحیح نیست');
    const raw=randomBytes(32).toString('hex');
    await this.db.$transaction([
      this.db.platformAccess.create({data:{id:sha256(raw),scope:account.scope,expires:new Date(now+3600000)}}),
      this.db.platformAccess.deleteMany({where:{id:key}}),
    ]);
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
    operators.delete(req);
    if(!row || row.expires<=new Date()) throw new UnauthorizedException();
    const account=await identity(this.db);
    if(!account.username || row.scope!==account.scope) throw new UnauthorizedException();
    operators.set(req,account.username);
    return true;
  }
}

@Public()
@UseGuards(PlatformGuard)
@Controller('platform')
export class PlatformController {
  constructor(private db:PrismaService,private audit:AuditService){}
  @Post('credentials')
  async credentials(@Req() req:Request,@Body() b:{username:string;current:string;next:string},@Res({passthrough:true}) res:Response){
    const account=await identity(this.db);
    const session=await this.db.platformAccess.findUnique({where:{id:sessionId(req)}});
    if(!session||session.scope!==account.scope||session.expires<=new Date())throw new UnauthorizedException();
    if(typeof b?.username!=='string'||!/^[a-zA-Z0-9._-]{3,48}$/.test(b.username)||typeof b.current!=='string'||b.current.length>256||typeof b.next!=='string'||b.next.trim().length<12||b.next.length>256||b.current===b.next)throw new BadRequestException('نام کاربری یا گذرواژه جدید معتبر نیست');
    const [salt,hash]=(account.digest||'').split(':');
    const key='rotation:'+sessionId(req);
    const tries=await this.db.$queryRaw<Array<{scope:string}>>`
      INSERT INTO ${prefix}"PlatformAccess" ("id","scope","expires") VALUES (${key},'1',${session.expires})
      ON CONFLICT ("id") DO UPDATE SET "scope"=(("PlatformAccess"."scope")::int+1)::text RETURNING "scope"`;
    if(Number(tries[0]?.scope)>5)throw new HttpException('دوباره وارد شوید',429);
    const actual=await promisify(scrypt)(b.current,salt,32) as Buffer;
    if(!timingSafeEqual(actual,Buffer.from(hash,'hex')))throw new BadRequestException('گذرواژه فعلی درست نیست');
    const fresh=randomBytes(24).toString('hex');
    const digest=fresh+':'+(await promisify(scrypt)(b.next,fresh,32) as Buffer).toString('hex');
    const data={username:b.username,digest};
    await this.db.$transaction(async tx=>{
      if(account.configured)await tx.platformCredential.update({where:{id:1,digest:account.digest},data});
      else await tx.platformCredential.create({data:{id:1,...data}});
      await tx.platformAccess.deleteMany({where:{scope:account.scope}});
      await this.audit.record(tx,{action:'platform.credentials.changed',targetType:'platform',targetId:'1',payload:{...auditOperator(req),newUsername:b.username}});
    },{isolationLevel:'Serializable'});
    res.clearCookie(cookie,options);
    return {ok:true};
  }
  @Post('logout')
  async logout(@Req() req:Request,@Res({passthrough:true}) res:Response){
    await this.db.platformAccess.deleteMany({where:{id:sessionId(req)}});
    res.clearCookie(cookie,options);
    return {ok:true};
  }
  @Get('leads')
  @Header('Cache-Control','private, no-store')
  async leads(){
    if(process.env.VERCEL_ENV==='preview' && !qa) throw new UnauthorizedException();
    const where = {closed:false};
    const [total,rows] = await this.db.$transaction([
      this.db.siteLead.count({where}),
      this.db.siteLead.findMany({where,orderBy:{createdAt:'asc'},take:50}),
    ]);
    return {total,rows};
  }

  @Post('leads/close')
  async closeLead(@Body() data:{id?:string}){
    if(process.env.VERCEL_ENV==='preview' && !qa) throw new UnauthorizedException();
    if(typeof data?.id !== 'string' || data.id.length!==36) throw new BadRequestException();
    return this.db.siteLead.updateMany({where:{id:data.id,closed:false},data:{closed:true}});
  }

  @Get('overview')
  @Header('Cache-Control','private, no-store')
  async overview(){
    const start=Date.now();
    const since=new Date(start-30*86400000);
    const [buildings,people,balances,events,activity,devices,contacts,plans,flows,requests,pending,invites,bills]=await Promise.all([
      this.db.building.findMany({select:{id:true,slug:true,name:true,city:true,latitude:true,longitude:true,createdAt:true,facilities:{where:{active:true},orderBy:{name:'asc'},select:{name:true}},units:{select:{id:true,number:true,floor:true,block:true,areaM2:true}}},orderBy:{name:'asc'}}),
      this.db.user.findMany({select:{id:true,phone:true,displayName:true,lastSeenAt:true,createdAt:true,memberships:{select:{id:true,guardDuty:true,buildingId:true,role:true,unit:{select:{id:true,number:true}}}}},orderBy:{createdAt:'desc'}}),
      this.db.$queryRaw<Array<{id:string;fund:string;amount:string}>>`SELECT e."buildingId" AS id,l.fund::text AS fund,SUM(l."debitRial"-l."creditRial")::text AS amount FROM ${prefix}"JournalLine" l JOIN ${prefix}"JournalEntry" e ON e.id=l."entryId" WHERE l.account='bank' GROUP BY e."buildingId",l.fund`,
      this.db.loginPoint.findMany({where:{createdAt:{gte:since}},select:{userId:true,region:true,createdAt:true},orderBy:{createdAt:'desc'}}),
      this.db.auditEvent.groupBy({by:['buildingId','action'],where:{createdAt:{gte:since}},_count:true}),
      this.db.pushDevice.count(),this.db.directoryContact.findMany(),this.db.platformPlan.findMany(),this.db.journalLine.findMany({where:{account:"bank",entry:{createdAt:{gte:since}}},select:{debitRial:true,creditRial:true,entry:{select:{seq:true,memo:true,createdAt:true,buildingId:true}}}})
      ,this.db.serviceRequest.findMany({where:{OR:[{createdAt:{gte:since}},{status:{in:['RECEIVED','REVIEWING','ASSIGNED']}}]},select:{id:true,title:true,number:true,body:true,unitId:true,requesterId:true,assigneeId:true,buildingId:true,createdAt:true,status:true,dueAt:true}}),
      this.db.payment.findMany({where:{status:'PENDING'},select:{id:true,unitId:true,makerId:true,bankReference:true,paidOn:true,source:true,memo:true,receiptMime:true,buildingId:true,createdAt:true,amountRial:true}}),
      this.db.invite.findMany({where:{createdAt:{gte:since}},select:{id:true,unitId:true,phone:true,displayName:true,role:true,expiresAt:true,invitedById:true,buildingId:true,createdAt:true,usedAt:true}}),
      // One state per unit. An unpaid past deadline takes precedence over a newer paid bill.
      this.db.$queryRaw<Array<{unitId:string;status:string}>>`
        SELECT DISTINCT ON (s."unitId") s."unitId",
          CASE WHEN s.status <> 'PAID' AND s."dueDate" < ${new Date(start)}
            THEN 'OVERDUE' ELSE s.status::text END AS status
        FROM ${prefix}"Statement" s
        JOIN ${prefix}"FiscalPeriod" p ON p.id = s."periodId"
        WHERE p."publishedAt" <= ${new Date(start)}
        ORDER BY s."unitId", (s.status <> 'PAID' AND s."dueDate" < ${new Date(start)}) DESC,
                 (s.status <> 'PAID') DESC, s."dueDate" DESC, s.id DESC`
    ]);
    const directory=new Map(contacts.map(c=>[c.userId,c.phone]));
    const billState=Object.fromEntries(bills.map(row=>[row.unitId,row.status]));
    return {billState,financeEnabled:platformFinanceEnabled(),sampleMap:qa||process.env.CI==='true',asOf:start,username:(await identity(this.db)).username,plans,flows,requests,pending,invites,buildings,people:people.map(u=>({...u,contact:directory.get(u.id)??u.phone})),balances,events,activity,devices,ms:Date.now()-start,analytics:process.env.PLATFORM_ANALYTICS==='true',push:!!process.env.VAPID_PRIVATE && !!process.env.VAPID_PUBLIC && !!process.env.VAPID_CONTACT};
  }
  @Post('location')
  async location(@Req() req:Request,@Body() b:{id:string;city:string;latitude:number;longitude:number;previous:string}){
    if(typeof b?.id!=='string'||typeof b.city!=='string'||!b.city.trim()||b.city.length>60||
       !Number.isFinite(b.latitude)||b.latitude<24.7||b.latitude>40||!Number.isFinite(b.longitude)||b.longitude<43.8||b.longitude>63.6)
      throw new BadRequestException('نام شهر و مختصات ایران را بررسی کنید');
    return this.db.$transaction(async tx=>{
      const prev=await tx.building.findUnique({where:{id:b.id},select:{city:true,latitude:true,longitude:true}});
      if(!prev||JSON.stringify([prev.city,prev.latitude,prev.longitude])!==b.previous)throw new HttpException('موقعیت تغییر کرده است',409);
      const data={city:b.city.trim(),latitude:b.latitude,longitude:b.longitude};
      const r=await tx.building.updateMany({where:{id:b.id,...prev},data});
      if(!r.count)throw new HttpException('موقعیت تغییر کرده است',409);
      await this.audit.record(tx,{action:'platform.location',buildingId:b.id,targetType:'building',targetId:b.id,payload:{...auditOperator(req),before:prev,after:data}});
      return {ok:true};
    });
  }
  @Post('duty')
  async duty(@Req() req:Request,@Body() b:{id:string;buildingId:string;guardDuty:boolean}){
    if(typeof b?.id!=='string'||typeof b.buildingId!=='string'||typeof b.guardDuty!=='boolean')throw new BadRequestException();
    return this.db.$transaction(async tx=>{
      const r=await tx.membership.updateMany({where:{id:b.id,buildingId:b.buildingId,role:'LOBBY',guardDuty:!b.guardDuty},data:{guardDuty:b.guardDuty}});
      if(!r.count)throw new HttpException('نقش یا مسئولیت تغییر کرده است',409);
      await this.audit.record(tx,{action:'platform.duty',buildingId:b.buildingId,targetType:'membership',targetId:b.id,payload:{...auditOperator(req),guardDuty:b.guardDuty}});
      return {ok:true};
    });
  }
  @Get('pulse')
  @Header('Cache-Control','private, no-store')
  async pulse(){
    const now=Date.now(),since=new Date(now-30*86400000);
    const [audit,payments,requests,seen,bills,bookingSteps]=await Promise.all([
      this.db.auditEvent.findMany({where:{buildingId:{not:null},createdAt:{gte:since}},select:{buildingId:true,createdAt:true,actorId:true,action:true,targetType:true,targetId:true}}),
      this.db.payment.findMany({where:{OR:[{createdAt:{gte:since}},{decidedAt:{gte:since}},{status:'PENDING'}]},select:{id:true,buildingId:true,unitId:true,createdAt:true,makerId:true,checkerId:true,status:true,amountRial:true,decidedAt:true}}),
      this.db.requestEvent.findMany({where:{createdAt:{gte:since}},select:{actorId:true,createdAt:true,kind:true,status:true,request:{select:{id:true,buildingId:true,unitId:true,number:true}}}}),
      this.db.user.findMany({where:{lastSeenAt:{gte:since}},select:{id:true,lastSeenAt:true}}),
      // Keep zero balances with ledger activity, excluding units without a qualifying line.
      this.db.$queryRaw<Array<{unitId:string;dueDate:Date;issuedAt:Date;amountRial:string;balance:string}>>`
        WITH latest AS (
          SELECT DISTINCT ON (s."unitId") s."unitId", s."dueDate", s."issuedAt", s."amountRial"
          FROM ${prefix}"Statement" s
          JOIN ${prefix}"FiscalPeriod" p ON p.id = s."periodId"
          WHERE p."publishedAt" IS NOT NULL AND s."dueDate" <= ${new Date(now)}
          ORDER BY s."unitId", s."dueDate" DESC, s.id DESC
        )
        SELECT b."unitId", b."dueDate", b."issuedAt", b."amountRial"::text AS "amountRial",
               SUM(l."debitRial" - l."creditRial")::text AS balance
        FROM latest b
        JOIN ${prefix}"JournalLine" l ON l."unitId" = b."unitId" AND l.account = 'receivable'
        JOIN ${prefix}"JournalEntry" e ON e.id = l."entryId" AND e."createdAt" <= b."dueDate"
        WHERE b."issuedAt" <= b."dueDate"
        GROUP BY b."unitId", b."dueDate", b."issuedAt", b."amountRial"
        ORDER BY b."dueDate" DESC, b."unitId"`,
      this.db.bookingEvent.findMany({where:{createdAt:{gte:since}},select:{createdAt:true,actorId:true,kind:true,status:true,booking:{select:{id:true,unitId:true,buildingId:true,facility:{select:{name:true}}}}}})
    ]);
    const recordedBookings=new Set(bookingSteps.map(x=>x.booking.id));
    const paymentUnits=new Map(payments.map(x=>[x.id,x.unitId]));
    return {now,seen,bills,events:[
      ...bookingSteps.map(x=>({b:x.booking.buildingId,u:x.booking.unitId,a:x.actorId,t:x.createdAt,s:'رزرو '+x.booking.facility.name,bookingState:x.status||x.kind,id:x.booking.id})),
      ...audit.filter(x=>x.targetType!=='Booking'||!recordedBookings.has(x.targetId)).map(x=>({b:x.buildingId,u:x.targetType.toLowerCase()==='unit'?x.targetId:paymentUnits.get(x.targetId),a:x.actorId,t:x.createdAt,s:x.action,id:x.targetId})),
      ...requests.map(x=>({b:x.request.buildingId,u:x.request.unitId,a:x.actorId,t:x.createdAt,s:'درخواست '+x.request.number+' • '+x.kind,id:x.request.id})),
      ...payments.flatMap(x=>[{b:x.buildingId,u:x.unitId,a:x.makerId,t:x.createdAt,s:'ثبت پرداخت',amount:String(x.amountRial),id:x.id},...(x.decidedAt?[{b:x.buildingId,u:x.unitId,a:x.checkerId,t:x.decidedAt,s:x.status==='POSTED'?'تأیید پرداخت':'رد پرداخت',amount:String(x.amountRial),id:x.id}]:[])])
    ].sort((a,b)=>Number(b.t)-Number(a.t))};
  }
  @Post('journeys')
  @Header('Cache-Control','private, no-store')
  async journeys(@Req() req:Request,@Body() b:{id:string;unit?:string}){
    if(!b||typeof b.id!=='string'||!b.id||typeof b.unit!=='string')throw new BadRequestException();
    const buildingId=b.id,where={buildingId,...(b.unit?{unitId:b.unit}:{})};
    if(b.unit&&!await this.db.unit.findFirst({where:{buildingId,id:b.unit},select:{id:true}}))throw new BadRequestException();
    const [notes,visits,packages,requests,bookings,shifts,passes,payments]=await Promise.all([
      this.db.deskNote.findMany({where:{unit:{buildingId},...(b.unit?{unitId:b.unit}:{})}}),
      this.db.visit.findMany({where,select:{id:true,unitId:true,createdAt:true,createdById:true,kind:true,status:true,expectedOn:true,note:true,askedAt:true,answeredAt:true,answeredBy:true,answer:true,answerNote:true,arrivedAt:true,leftAt:true}}),
      this.db.package.findMany({where,select:{id:true,unitId:true,number:true,createdAt:true,receivedById:true,status:true,carrier:true,remindedAt:true,pickedUpAt:true,handedById:true,override:true}}),
      this.db.serviceRequest.findMany({where,select:{id:true,number:true,title:true,body:true,unitId:true,assigneeId:true,requesterId:true,status:true,createdAt:true,dueAt:true,doneAt:true,closedAt:true,rating:true,feedback:true,events:{orderBy:{createdAt:'asc'},select:{createdAt:true,actorId:true,kind:true,note:true,internal:true,status:true}}}}),
      this.db.booking.findMany({where,select:{id:true,unitId:true,status:true,createdAt:true,userId:true,startAt:true,endAt:true,people:true,facility:{select:{name:true}},reason:true,events:{orderBy:{createdAt:'asc'},select:{createdAt:true,actorId:true,kind:true,note:true,status:true}}}}),
      b.unit?[]:this.db.shiftNote.findMany({where:{buildingId}}),
      this.db.visitorPass.findMany({where,select:{id:true,unitId:true,active:true,createdAt:true,createdById:true,from:true,to:true,until:true,note:true}}),
      this.db.payment.findMany({where,select:{id:true,unitId:true,status:true,createdAt:true,makerId:true,amountRial:true,decidedAt:true,checkerId:true,reason:true,memo:true}})
    ]);
    const step=(at:Date|null,title:string,actor:string|null=null,note?:string|null,state?:string|null)=>({at,title,actor,note,state});
    const card=(id:string,unit:string|null,group:string,title:string,state:string,steps:ReturnType<typeof step>[],owner?:string|null,due?:Date|null)=>{
      const trail=steps.filter(s=>s.at).sort((a,b)=>Number(a.at)-Number(b.at));
      return {id,unit,group,title,state,trail,owner,due,latest:trail[trail.length-1].at};
    };
    const rows=[
      ...notes.map(x=>card(x.unitId,x.unitId,'لابی','دستور فعلی واحد به لابی','آخرین نسخه',[
        step(x.updatedAt,'ویرایش دستور',x.updatedById,[x.text,x.quietFrom&&x.quietTo?'ساعت سکوت '+x.quietFrom+' تا '+x.quietTo:'',x.holdPackages?'مرسوله فقط نزد لابی بماند':''].filter(Boolean).join(' • '))])),
      ...visits.map(x=>card(x.id,x.unitId,'لابی','مراجعه • '+(({GUEST:'مهمان',DELIVERY:'پیک',SERVICE:'خدمات'} as Record<string,string>)[x.kind]||'سایر'),x.status,[
        step(x.createdAt,'ثبت مراجعه',x.createdById,[x.expectedOn,x.note].filter(Boolean).join(' • ')),step(x.askedAt,'استعلام از واحد'),
        step(x.answeredAt,'پاسخ واحد',x.answeredBy,x.answerNote,x.answer),step(x.arrivedAt,'ورود'),step(x.leftAt,'خروج')])),
      ...packages.map(x=>card(x.id,x.unitId,'لابی','مرسوله '+x.number,x.status,[step(x.createdAt,'دریافت در لابی',x.receivedById,x.carrier),step(x.remindedAt,'یادآوری'),step(x.pickedUpAt,'تحویل',x.handedById,x.override)])),
      ...passes.map(x=>card(x.id,x.unitId,'لابی','مجوز تردد',!x.active?'غیرفعال':x.until&&x.until<new Date()?'منقضی':'فعال',[step(x.createdAt,'صدور مجوز',x.createdById,[x.from,x.to,x.note].filter(Boolean).join(' • '))],null,x.until)),
      ...shifts.map(x=>card(x.id,null,'شیفت','دفتر لابی',x.kind,[step(x.createdAt,x.kind,x.authorId,x.text)])),
      ...requests.map(x=>card(x.id,x.unitId,'خدمات','درخواست '+x.number+' • '+x.title+(x.rating?' • امتیاز '+x.rating+'/۵':''),x.status,[
        step(x.createdAt,'ثبت درخواست',x.requesterId,x.body),...x.events.filter(e=>e.kind!=='created'||e.note).map(e=>step(e.createdAt,e.kind,e.actorId,(e.internal?'داخلی • ':'')+(e.note||''),e.status))],x.assigneeId,x.dueAt)),
      ...bookings.map(x=>({...card(x.id,x.unitId,'رزرو','رزرو '+x.facility.name,x.status,[step(x.createdAt,'ثبت رزرو '+x.facility.name,x.userId,x.reason),...x.events.filter(e=>e.kind!=='created'||e.note).map(e=>step(e.createdAt,e.kind,e.actorId,e.note,e.status))],null,x.startAt),facility:x.facility.name,ends:x.endAt,people:x.people})),
      ...payments.map(x=>card(x.id,x.unitId,'مالی','پرداخت '+x.amountRial.toString()+' ریال',x.status,[step(x.createdAt,'ثبت پرداخت',x.makerId,x.memo),step(x.decidedAt,'بررسی مالی',x.checkerId,x.reason,x.status)]))
    ].sort((a,b)=>Number(b.latest)-Number(a.latest));
    await this.db.$transaction(async tx=>this.audit.record(tx,{buildingId,targetType:b.unit?'unit':'building',targetId:b.unit||buildingId,action:'platform.journeys.read',payload:{...auditOperator(req),count:rows.length}}));
    return {rows};
  }
  @Post('building')
  @Header('Cache-Control','private, no-store')
  async building(@Body() b:{id:string}){
    if(!b?.id||typeof b.id!=='string')throw new BadRequestException();
    const where={buildingId:b.id};
    const line=(kind:string,at:Date,title:string,unit:string|null,actor:string|null,status:string,amount:string|null)=>({kind,at,title,unit,actor,status,amount});
    const [debts,statements,periods,plan,checks]=await Promise.all([
      this.db.journalLine.groupBy({by:['unitId'],where:{account:'receivable',unit:where,entry:where},_sum:{debitRial:true,creditRial:true}}),
      this.db.statement.findMany({where,select:{id:true,unitId:true,status:true,dueDate:true,amountRial:true,period:{select:{year:true,month:true,publishedAt:true}}}}),
      this.db.fiscalPeriod.findMany({where,select:{year:true,month:true,status:true,closedAt:true},orderBy:[{year:'desc'},{month:'desc'}]}),
      this.db.platformPlan.findUnique({where}),
      this.db.expense.findMany({where:{...where,status:"PENDING"},select:{id:true,makerId:true,title:true,amountRial:true,band:true,approvals:{select:{approverId:true,decision:true}}}})
    ]);
    const groups=await Promise.all([
      this.db.payment.findMany({where,select:{createdAt:true,status:true,amountRial:true,unitId:true,makerId:true}}).then(items=>items.map(x=>line('پرداخت',x.createdAt,'واریز',x.unitId,x.makerId,x.status,String(x.amountRial)))),
      this.db.expense.findMany({where,select:{createdAt:true,title:true,status:true,amountRial:true,makerId:true}}).then(items=>items.map(x=>line('هزینه',x.createdAt,String(x.title),null,x.makerId,x.status,String(x.amountRial)))),
      this.db.serviceRequest.findMany({where,select:{id:true,createdAt:true,unitId:true,title:true,status:true,requesterId:true,assigneeId:true,dueAt:true}}).then(items=>items.map(x=>({...line('درخواست',x.createdAt,String(x.title),x.unitId,x.requesterId,x.status,null),caseId:x.id,assigned:x.assigneeId,due:x.dueAt}))),
      this.db.booking.findMany({where,select:{createdAt:true,unitId:true,status:true,startAt:true,endAt:true,userId:true,facility:{select:{name:true}}}}).then(items=>items.map(x=>({...line('رزرو',x.createdAt,'رزرو '+x.facility.name,x.unitId,x.userId,x.status,null),startAt:x.startAt,endAt:x.endAt}))),
      this.db.notice.findMany({where,select:{createdAt:true,title:true,authorId:true}}).then(items=>items.map(x=>line('اطلاعیه',x.createdAt,String(x.title),null,x.authorId,'',null))),
      this.db.contract.findMany({where,select:{createdAt:true,title:true,amountRial:true,endsOn:true,endedAt:true,createdById:true}}).then(items=>items.map(x=>line('قرارداد',x.createdAt,String(x.title),null,x.createdById,x.endedAt?'خاتمه‌یافته':x.endsOn<new Date()?'منقضی':'جاری',x.amountRial?.toString()??null))),
      this.db.maintenancePlan.findMany({where,select:{nextDueAt:true,title:true,active:true}}).then(items=>items.map(x=>line('نگهداری',x.nextDueAt,String(x.title),null,null,x.active?'فعال':'غیرفعال',null))),
      this.db.poll.findMany({where,select:{createdAt:true,title:true,closesAt:true,createdById:true}}).then(items=>items.map(x=>line('نظرسنجی',x.createdAt,String(x.title),null,x.createdById,'',null))),
      this.db.package.findMany({where,select:{createdAt:true,unitId:true,status:true,receivedById:true}}).then(items=>items.map(x=>line('مرسوله',x.createdAt,'مرسوله',x.unitId,x.receivedById,x.status,null))),
      this.db.visit.findMany({where,select:{createdAt:true,unitId:true,status:true,createdById:true}}).then(items=>items.map(x=>line('تردد',x.createdAt,'مراجعه',x.unitId,x.createdById,x.status,null))),
      this.db.shiftNote.findMany({where,select:{createdAt:true,kind:true,authorId:true}}).then(items=>items.map(x=>line('شیفت',x.createdAt,String(x.kind),null,x.authorId,'',null))),
      this.db.renovationPermit.findMany({where,select:{createdAt:true,unitId:true,status:true,requestedById:true}}).then(items=>items.map(x=>line('بازسازی',x.createdAt,'مجوز',x.unitId,x.requestedById,x.status,null))),
      this.db.parkingAlert.findMany({where,select:{createdAt:true,unitId:true,answeredAt:true,reporterId:true}}).then(items=>items.map(x=>line('پارکینگ',x.createdAt,'گزارش',x.unitId,x.reporterId,x.answeredAt?'پاسخ داده':'باز',null))),
      this.db.keyDeposit.findMany({where,select:{createdAt:true,unitId:true,status:true,createdById:true}}).then(items=>items.map(x=>line('کلید',x.createdAt,'امانت',x.unitId,x.createdById,x.status,null))),
      this.db.importJob.findMany({where,select:{createdAt:true,status:true,actorId:true}}).then(items=>items.map(x=>line('ورود فایل',x.createdAt,'فایل',null,x.actorId,x.status,null))),
      this.db.clearance.findMany({where,select:{issuedAt:true,unitId:true}}).then(items=>items.map(x=>line('تسویه',x.issuedAt,'مفاصاحساب',x.unitId,null,'',null))),
      this.db.journalLine.findMany({where:{entry:where,unit:where,account:'receivable'},select:{unitId:true,debitRial:true,creditRial:true,entry:{select:{seq:true,createdAt:true,createdById:true}}}}).then(rows=>rows.map(x=>line('گردش واحد',x.entry.createdAt,'سند '+x.entry.seq,x.unitId,x.entry.createdById,x.debitRial.gt(0)?'بدهکار':'بستانکار',String(x.debitRial.gt(0)?x.debitRial:x.creditRial)))),
      this.db.journalEntry.findMany({where,select:{createdAt:true,kind:true,seq:true,createdById:true}}).then(items=>items.map(x=>line('دفتر مالی',x.createdAt,String(x.kind)+' • سند '+x.seq,null,x.createdById,'',null))),
      this.db.auditEvent.findMany({where:{OR:[where,{buildingId:null,targetType:'user',action:{in:['platform.contact','platform.rename']},targetId:{in:(await this.db.membership.findMany({where,select:{userId:true}})).map(m=>m.userId)}}]},select:{createdAt:true,action:true,targetType:true,targetId:true,actorId:true}}).then(items=>items.map(x=>line('تاریخچه',x.createdAt,String(x.action),x.targetType.toLowerCase()==='unit'?x.targetId:null,x.actorId,'',null))),
      this.db.membership.findMany({where,select:{createdAt:true,unitId:true,role:true,userId:true}}).then(items=>items.map(x=>line('اعضا',x.createdAt,String(x.role),x.unitId,x.userId,'',null))),
      this.db.notification.findMany({where,select:{createdAt:true,kind:true,title:true}}).then(items=>items.map(x=>line('اعلان',x.createdAt,x.kind==='booking'?x.title:String(x.kind),null,null,'',null))),
      this.db.parkingSpot.findMany({where,select:{createdAt:true,unitId:true,active:true}}).then(items=>items.map(x=>line('جای پارک',x.createdAt,'پارکینگ',x.unitId,null,x.active?'فعال':'غیرفعال',null))),
      this.db.vehicle.findMany({where,select:{createdAt:true,unitId:true,createdById:true}}).then(items=>items.map(x=>line('خودرو',x.createdAt,'خودرو',x.unitId,x.createdById,'',null))),
      this.db.visitorPass.findMany({where,select:{createdAt:true,unitId:true,active:true,createdById:true}}).then(items=>items.map(x=>line('مجوز ورود',x.createdAt,'مجوز',x.unitId,x.createdById,x.active?'فعال':'غیرفعال',null))),
      this.db.requestEvent.findMany({where:{request:where},select:{createdAt:true,kind:true,status:true,actorId:true,request:{select:{title:true,unitId:true}}}}).then(rs=>rs.map(x=>line('تغییر درخواست',x.createdAt,x.request.title,x.request.unitId,x.actorId,x.status??x.kind,null))),
      this.db.bookingEvent.findMany({where:{booking:where},select:{createdAt:true,kind:true,status:true,actorId:true,booking:{select:{unitId:true,facility:{select:{name:true}}}}}}).then(rs=>rs.map(x=>line('تغییر رزرو',x.createdAt,x.booking.facility.name+' • '+x.kind,x.booking.unitId,x.actorId,x.status??'',null))),
      this.db.approval.findMany({where:{expense:where},select:{createdAt:true,approverId:true,decision:true,expense:{select:{title:true}}}}).then(rs=>rs.map(x=>line('تأیید هزینه',x.createdAt,x.expense.title,null,x.approverId,x.decision,null)))
    ]);
    const events=groups.flat().sort((x,y)=>+y.at-+x.at);
    return {checks:checks.map(x=>({...x,required:BANDS[x.band].approvals,roles:[...BANDS[x.band].approverRoles,'ADMIN']})),events,periods,statements,plan,debts:debts.map(x=>({unit:x.unitId,amount:String(BigInt(String(x._sum.debitRial??0))-BigInt(String(x._sum.creditRial??0)))}))};
  }
  @Post('unit')
  async updateUnit(@Req() req:Request,@Body() b:{id:string;buildingId:string;number:string;floor:number;block:string|null;areaM2:string;version:string}){
    if(!b || ![b.id,b.buildingId,b.number,b.areaM2,b.version].every(x=>typeof x==='string'&&x.trim())||b.number.length>10||
      (b.block!==null&&(typeof b.block!=='string'||b.block.length>40))||!Number.isInteger(b.floor)||b.floor< -5||b.floor>1000||
      !/^\d{1,6}(\.\d{1,2})?$/.test(b.areaM2)||Number(b.areaM2)<=0)throw new BadRequestException('شماره، طبقه یا متراژ نامعتبر است');
    return this.db.$transaction(async tx=>{
      const where={id:b.id,buildingId:b.buildingId};
      const prev=await tx.unit.findFirst({where});
      if(!prev||JSON.stringify([prev.number,prev.floor,prev.block,String(prev.areaM2)])!==b.version)throw new HttpException('واحد تغییر کرده است. تازه‌سازی کنید',409);
      const data={number:b.number.trim(),floor:b.floor,block:b.block?.trim()||null,areaM2:b.areaM2};
      await tx.unit.update({where,data});
      await this.audit.record(tx,{buildingId:b.buildingId,targetType:'unit',targetId:b.id,action:'platform.unit',payload:{before:b.version,after:data,...auditOperator(req)}});
      return {ok:true};
    },{isolationLevel:'Serializable'}).catch(e=>{if(['P2002','P2034'].includes(e.code))throw new HttpException('شماره تکراری یا تغییر هم‌زمان',409);throw e});
  }
  @Post('plan')
  async updatePlan(@Req() req:Request,@Body() b:{id:string;tier:string;state:string;until:string|null;revision:number}){
    if(typeof b?.id!=='string'||!Number.isInteger(b.revision)||!['FREE','PANJEREH','TALAR','EMARAT'].includes(b.tier)||!['trial','active','paused','expired'].includes(b.state)||
      (b.until!==null&&(typeof b.until!=='string'||!/^\d{4}-\d\d-\d\d$/.test(b.until)||!Number.isFinite(Date.parse(b.until))||new Date(b.until).toISOString().slice(0,10)!==b.until)))throw new BadRequestException();
    return this.db.$transaction(async tx=>{
      await tx.building.findUniqueOrThrow({where:{id:b.id}});
      const where={buildingId:b.id},data={tier:b.tier,state:b.state,until:b.until};
      const before=await tx.platformPlan.findUnique({where});
      if((before?.revision??0)!==b.revision)throw new HttpException('نسخه عضویت تغییر کرده است',409);
      if(before)await tx.platformPlan.update({where:{...where,revision:b.revision},data:{...data,revision:{increment:1}}});
      else await tx.platformPlan.create({data:{...data,...where}});
      await this.audit.record(tx,{buildingId:b.id,targetId:b.id,targetType:'building',action:'platform.plan',payload:{after:data,...auditOperator(req)}});
      return {ok:true};
    });
  }
  @Post('edit')
  async edit(@Req() req:Request,@Body() b:{id:string;type:string;name:string;previous:string|null}){
    if(!b?.id || typeof b.id!=='string'||typeof b.name!=='string'|| !b.name.trim() || b.name.length>100 || !['building','user'].includes(b.type) || !(b.previous===null||typeof b.previous==='string')) throw new BadRequestException();
    return this.db.$transaction(async tx=>{
      const name=b.name.trim();
      const result=b.type==='building'?await tx.building.updateMany({where:{id:b.id,name:b.previous??''},data:{name}}):await tx.user.updateMany({where:{id:b.id,displayName:b.previous},data:{displayName:name}});
      if(!result.count) throw new HttpException('داده تغییر کرده است. تازه‌سازی کنید',409);
      await this.audit.record(tx,{buildingId:b.type==='building'?b.id:null,action:'platform.rename',targetType:b.type,targetId:b.id,payload:{...auditOperator(req),before:b.previous,after:name}});
      return result;
    });
  }
  @Post('contact')
  async contact(@Req() req:Request,@Body() b:{id:string;phone:string;previous:string}){
    if(typeof b?.id!=='string'||typeof b.phone!=='string'||typeof b.previous!=='string')throw new BadRequestException();
    const phone=normalizePhone(b.phone);
    return this.db.$transaction(async tx=>{
      const u=await tx.user.findUniqueOrThrow({where:{id:b.id}});
      const where={userId:u.id};
      const old=await tx.directoryContact.findUnique({where});
      if((old?.phone??u.phone)!==b.previous)throw new HttpException('اطلاعات تغییر کرده است',409);
      await tx.directoryContact.upsert({where,update:{phone},create:{...where,phone}});
      await this.audit.record(tx,{targetType:'user',targetId:u.id,action:'platform.contact',payload:{...auditOperator(req)}});
      return {ok:true};
    },{isolationLevel:'Serializable'});
  }
  @Post('finance')
  finance(@Body() b:{id:string}){
    if(typeof b?.id!=='string'||!b.id)throw new BadRequestException();
    if(!platformFinanceEnabled())throw new HttpException('Not Found',404);
    return financeReport(this.db,b.id);
  }
  @Post('annotation')
  async annotation(@Req() req:Request,@Body() b:{id:string;buildingId:string;kind:string;previous:string|null;value:string}){
    if(!b||![b.id,b.buildingId,b.value].every(v=>typeof v==='string'&&v.trim())||
      !['payment','invite'].includes(b.kind)||b.value.length>100||
      (b.previous!==null&&typeof b.previous!=='string'))throw new BadRequestException();
    const where={id:b.id,buildingId:b.buildingId};
    const value=b.value.trim();
    return this.db.$transaction(async tx=>{
      const result=b.kind==='payment'
        ?await tx.payment.updateMany({where:{...where,status:'PENDING',memo:b.previous},data:{memo:value}})
        :await tx.invite.updateMany({where:{...where,usedAt:null,expiresAt:{gt:new Date()},displayName:b.previous},data:{displayName:value}});
      if(result.count!==1)throw new HttpException('وضعیت یا اطلاعات تغییر کرده است. صفحه را تازه کنید.',409);
      await this.audit.record(tx,{buildingId:b.buildingId,targetType:b.kind,targetId:b.id,action:'platform.annotation',payload:{...auditOperator(req),before:b.previous,after:value}});
      return {ok:true};
    });
  }
  @Post('support')
  async support(@Req() req:Request,@Body() b:{buildingId:string;id:string;note:string;assignee:string;status:string;previous:string|null}){
    if(!b||![b.buildingId,b.id,b.note,b.status].every(x=>typeof x==='string'&&x.trim())||b.note.trim().length<5||b.note.length>500||typeof b.assignee!=='string')throw new BadRequestException('شرح رسیدگی بین ۵ و ۵۰۰ نویسه لازم است');
    return this.db.$transaction(async tx=>{
      const r=await tx.serviceRequest.findFirst({where:{buildingId:b.buildingId,id:b.id}});
      if(!r||!['RECEIVED','REVIEWING','ASSIGNED'].includes(r.status)||r.status!==b.status||r.assigneeId!==b.previous)throw new HttpException('وضعیت درخواست تغییر کرده است',409);
      if(b.assignee){
        const member=await tx.membership.findFirst({where:{buildingId:r.buildingId,userId:b.assignee,role:{in:['STAFF','MANAGER','TECHNICIAN']}}});
        if(!member)throw new BadRequestException('مسئول معتبر نیست');
        await tx.serviceRequest.update({where:{id:r.id},data:{assigneeId:b.assignee,status:'ASSIGNED',contractor:null,contractorPhone:null}});
      }
      await tx.requestEvent.create({data:{requestId:r.id,kind:b.assignee?'assign':'note',note:'مدیر کل • '+b.note.trim(),status:b.assignee?'ASSIGNED':r.status,internal:!!b.assignee}});
      await tx.notification.create({data:{userId:b.assignee||r.requesterId,buildingId:r.buildingId,title:'پیگیری درخواست '+r.number,kind:'request',link:'/requests/'+r.id,body:b.note.trim()}});
      await this.audit.record(tx,{buildingId:r.buildingId,targetType:'ServiceRequest',targetId:r.id,action:b.assignee?'platform.assign':'platform.respond',payload:{...auditOperator(req),previous:r.assigneeId,next:b.assignee||r.assigneeId}});
      return {ok:true};
    },{isolationLevel:'Serializable'});
  }
  @Post('notify')
  async notify(@Req() req:Request,@Body() b:{userId:string;buildingId:string;title:string;link:string;stage:string;expires:number;proof:string;nonce:string}){
    if(!['/inbox','/statements','/requests','/booking','/home'].includes(b?.link))throw new BadRequestException();
    if(typeof b?.userId!=='string'||typeof b.buildingId!=='string'||typeof b.title!=='string'||!b.title.trim()||b.title.length>120) throw new BadRequestException();
    const where={userId:b.userId,buildingId:b.buildingId};
    if(!await this.db.membership.findFirst({where})) throw new BadRequestException();
    const review=b.stage==='review';
    const expires=review?Date.now()+180000:b.expires;
    const nonce=review?randomBytes(16).toString('hex'):b.nonce;
    if(!Number.isSafeInteger(expires)||expires<Date.now()||typeof nonce!=='string'||!/^[a-f0-9]{32}$/.test(nonce))throw new BadRequestException('بازبینی منقضی شده است');
    const proof=createHmac('sha256',(await identity(this.db)).scope).update(JSON.stringify([sessionId(req),where,b.title,b.link,expires,nonce])).digest('hex');
    if(review)return {expires,nonce,proof};
    if(b.stage!=='send'||b.proof!==proof)throw new BadRequestException('پیام را دوباره بازبینی کنید');
    const devices=await this.db.pushDevice.findMany({where:{userId:b.userId}});
    const note=await this.db.$transaction(async tx=>{
      const n=await tx.notification.create({data:{...where,id:'msg'+nonce,link:b.link,title:b.title.trim(),kind:'platform'}});
      await this.audit.record(tx,{action:'platform.notify',buildingId:b.buildingId,targetType:'notification',targetId:n.id,payload:{...auditOperator(req)}});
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
export async function wake(endpoint:string){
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
  @Post('status')
  @Header('Cache-Control', 'no-store')
  async status(@CurrentUser() user: SessionUser, @Body() body: { endpoint: string }) {
    validateEndpoint(body?.endpoint);
    const device = await this.db.pushDevice.findFirst({
      where: { endpoint: body.endpoint, userId: user.id },
      select: { userId: true },
    });
    return { active: !!device };
  }
  @Post('register')
  async register(@CurrentUser() user:SessionUser,@Body() b:{endpoint:string;remove?:boolean}){
    validateEndpoint(b?.endpoint);
    const endpoint=b.endpoint,userId=user.id;
    if(b.remove) return this.db.pushDevice.deleteMany({where:{endpoint,userId}});
    await this.db.pushDevice.upsert({where:{endpoint},create:{endpoint,userId},update:{userId}});
    return {ok:true};
  }
}

