import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Post, UseGuards } from '@nestjs/common';
import {createHmac,randomInt} from 'node:crypto';
import {PrismaService} from '../prisma/prisma.service.js';
import type {Role} from '../generated/prisma/enums.js';
import {CurrentUser,Public,Roles} from './decorators.js';
import type {SessionUser} from './auth.service.js';
import {PlatformGuard,wake} from './platform.controller.js';
import {SmsService} from './sms.service.js';
import {normalizePhone} from '../common/phone.js';

const resident=['OWNER','TENANT','PROXY'];
const choices=[...resident,'BOARD','ACCOUNTANT','MANAGER','STAFF','LOBBY','TECHNICIAN'];
const lab=process.env.OROSI_LAB==='yes'&&process.env.VERCEL_ENV==='preview';
function reject(message:string):never{throw new BadRequestException(message)}
function value(v:unknown,max=80){
 if(typeof v!=='string'||!v.trim()||v.trim().length>max)reject('اطلاعات درخواست را بررسی کنید');
 return v.trim();
}
const ascii=(s:string)=>s.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)%16));
const digest=(id:string,code:string)=>createHmac('sha256',process.env.JWT_SECRET||reject('تأیید شماره فعال نیست')).update(id+':'+code).digest('hex');
const select={id:true,buildingId:true,userId:true,memberId:true,unitId:true,kind:true,previous:true,proposed:true,status:true,note:true,reviewer:true,createdAt:true,updatedAt:true};
type Input=Record<string,unknown>;
async function list(db:PrismaService,buildingId?:string,userId?:string){
 const rows=await db.profileChange.findMany({where:{buildingId,userId},select,orderBy:{updatedAt:'desc'},take:200});
 const ids=rows.flatMap(r=>[r.userId,r.reviewer||'']);
 const [people,buildings,units]=await Promise.all([
  db.user.findMany({where:{id:{in:ids}},select:{id:true,displayName:true}}),
  db.building.findMany({where:{id:{in:rows.map(r=>r.buildingId)}},select:{id:true,name:true}}),
  db.unit.findMany({where:{id:{in:rows.map(r=>r.unitId||'')}},select:{id:true,number:true}})
 ]);
 const who=(id:string|null)=>people.find(p=>p.id===id)?.displayName;
 return rows.map(r=>({...r,person:who(r.userId),manager:who(r.reviewer),building:buildings.find(b=>b.id===r.buildingId)?.name,unit:units.find(x=>x.id===r.unitId)?.number}));
}
async function notify(db:PrismaService,ids:string[]){
 const devices=await db.pushDevice.findMany({where:{userId:{in:ids}}});
 await Promise.allSettled(devices.map(d=>wake(d.endpoint)));
}
@Public()
@UseGuards(PlatformGuard)
@Controller('platform/profile-changes')
export class ChangeDesk {
 constructor(private db:PrismaService){}
 @Get() all(){return list(this.db)}
 @Get(':id') building(@Param('id') id:string){return list(this.db,id)}
}

@Controller('buildings/:buildingId/changes')
export class Changes {
 constructor(private db:PrismaService,private sms:SmsService){}
 @Get() mine(@Param('buildingId') b:string,@CurrentUser() u:SessionUser){return list(this.db,b,u.id)}
 @Roles('MANAGER','ADMIN')
 @Get('queue') queue(@Param('buildingId') b:string){return list(this.db,b)}
 @Post()
 async create(@Param('buildingId') buildingId:string,@CurrentUser() u:SessionUser,@Body() x:Input){
  const kind=value(x?.kind),memberId=value(x.memberId),userId=u.id;
  const m=await this.db.membership.findFirst({where:{id:memberId,userId,buildingId}});
  if(!m)throw new ForbiddenException();
  let unitId=m.unitId,proposed=value(x.proposed),previous=u.displayName||'';
  if(kind==='ROLE'){
    if(!choices.includes(proposed)||m.role==='ADMIN')reject('تغییر دسترسی مدیر کل از این مسیر مجاز نیست');
    previous=m.role;
    if(resident.includes(proposed)&&!unitId){
      const unit=await this.db.unit.findFirst({where:{buildingId,number:ascii(value(x.unit,32))}});
      if(!unit)reject('شماره واحد معتبر نیست');
      unitId=unit.id;
    }
  }else if(kind==='PHONE'){
    proposed=normalizePhone(ascii(proposed));previous=u.phone;
    if(lab&&!proposed.startsWith('+9899999'))reject('فقط شمارهٔ تمرینی با پیش‌شماره ۰۹۹۹۹۹ مجاز است');
    if(await this.db.user.findUnique({where:{phone:proposed}}))reject('شماره قابل استفاده نیست');
  }else if(kind!=='NAME'||proposed.length<2)reject('نام و نام خانوادگی را وارد کنید');
  if(previous===proposed)reject('اطلاعات تغییری نکرده است');
  const managers=await this.db.membership.findMany({where:{buildingId,userId:{not:userId},role:{in:['MANAGER','ADMIN']}},select:{userId:true}});
  const ids=[...new Set(managers.map(m=>m.userId))];
  if(!ids.length)reject('مدیر دیگری برای بررسی این درخواست تعیین نشده است');
  const saved=await this.db.$transaction(async tx=>{
    const item=await tx.profileChange.create({data:{userId,buildingId,memberId,kind,previous,proposed,unitId,status:'OPEN'},select:{id:true}});
    await tx.notification.createMany({data:ids.map(id=>({userId:id,buildingId,kind:'notice',title:'درخواست تغییر پروفایل',link:'/changes/review'}))});
    return item;
  }).catch(e=>{if(e.code==='P2002')reject('درخواست مشابهی در انتظار بررسی است');throw e});
  await notify(this.db,ids);
  return saved;
 }
 @Roles('MANAGER','ADMIN')
 @Post('review')
 async review(@Param('buildingId') b:string,@CurrentUser() u:SessionUser,@Body() x:Input){
  const id=value(x?.id),approve=x.approve;
  if(typeof approve!=='boolean')reject('نتیجه را انتخاب کنید');
  const note=approve?'':value(x.note,300);
  const target=await this.db.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'review:'+b}))`;
    const r=await tx.profileChange.findFirst({where:{id,buildingId:b,status:'OPEN'}});
    if(!r||r.userId===u.id||!await tx.membership.findFirst({where:{buildingId:b,userId:u.id,role:{in:['MANAGER','ADMIN']}}}))throw new ForbiddenException();
    const m=await tx.membership.findFirst({where:{id:r.memberId,buildingId:b,userId:r.userId}});
    if(approve&&!m)reject('عضویت تغییر کرده است');
    if(approve&&r.kind==='ROLE'){
      if(!m||m.role!==r.previous||!choices.includes(r.proposed))reject('سمت قبلی تغییر کرده است');
      const role=r.proposed as Role,unitId=resident.includes(role)?r.unitId:null;
      if(unitId&&!await tx.unit.findFirst({where:{id:unitId,buildingId:b}}))reject('واحد تغییر کرده است');
      if(await tx.membership.findFirst({where:{buildingId:b,userId:r.userId,role,unitId}}))reject('این نقش قبلاً ثبت شده است');
      if(m.role==='MANAGER'&&await tx.membership.count({where:{buildingId:b,role:'MANAGER'}})<=1)reject('ابتدا مدیر جایگزین تعیین کنید');
      await tx.membership.update({where:{id:m.id},data:{role,unitId,guardDuty:false}});
    }
    if(approve&&r.kind==='NAME'){
      const changed=await tx.user.updateMany({where:{id:r.userId,displayName:r.previous||null},data:{displayName:r.proposed}});
      if(!changed.count)reject('نام قبلی تغییر کرده است');
    }
    const status=!approve?'REJECTED':r.kind==='PHONE'?'VERIFY':'APPLIED';
    const row=await tx.profileChange.updateMany({where:{id,status:'OPEN'},data:{status,note,reviewer:u.id}});
    if(!row.count)reject('قبلاً بررسی شده است');
    await tx.notification.create({data:{buildingId:b,userId:r.userId,kind:'notice',link:'/changes',title:!approve?'درخواست تغییر رد شد':status==='VERIFY'?'تأیید مدیر انجام شد؛ شمارهٔ تازه را تأیید کنید':'تغییر پروفایل تأیید و اعمال شد',body:note||'برای پیگیری به پروفایل بروید.'}});
    return r.userId;
  });
  await notify(this.db,[target]);return {ok:true};
 }
 @Post('phone')
 async phone(@Param('buildingId') b:string,@CurrentUser() u:SessionUser,@Body() x:Input){
  const id=value(x?.id);
  const r=await this.db.profileChange.findFirst({where:{id,buildingId:b,userId:u.id,kind:'PHONE',status:'VERIFY',previous:u.phone}});
  if(!r)throw new ForbiddenException();
  if(!x.code){
   const code=String(randomInt(100000,1000000)),now=Date.now();
   const send=await this.db.profileChange.updateMany({where:{id,status:'VERIFY',attempts:{lt:5},OR:[{expires:null},{expires:{lt:new Date(now+60000)}}]},data:{proof:digest(id,code),expires:new Date(now+120000)}});
   if(!send.count)reject('برای ارسال دوباره یک دقیقه صبر کنید یا درخواست را لغو کنید');
   if(lab)return {practice:code};
   await this.sms.sendOtp(r.proposed,code);return {ok:true};
  }
  const code=ascii(value(x.code,6));
  const claimed=await this.db.profileChange.updateMany({where:{id,status:'VERIFY',proof:r.proof,expires:{gt:new Date()},attempts:{lt:5}},data:{attempts:{increment:1}}});
  if(!claimed.count||!r.proof||digest(id,code)!==r.proof)reject('کد معتبر نیست یا زمان آن به پایان رسیده است');
  await this.db.$transaction(async tx=>{
   const done=await tx.profileChange.updateMany({where:{id,status:'VERIFY',proof:r.proof,expires:{gt:new Date()}},data:{status:'APPLIED',proof:null}});
   if(!done.count)reject('کد معتبر نیست');
   if(await tx.invite.findFirst({where:{phone:r.proposed,usedAt:null,expiresAt:{gt:new Date()}}}))reject('شماره قابل استفاده نیست');
   await tx.user.update({where:{id:u.id,phone:r.previous},data:{phone:r.proposed}});
   await tx.otpCode.deleteMany({where:{phone:{in:[r.previous,r.proposed]}}});
   await tx.notification.create({data:{userId:u.id,buildingId:b,kind:'notice',title:'شمارهٔ همراه تغییر کرد',link:'/profile'}});
  });
  return {ok:true};
 }
 @Post('cancel')
 async cancel(@Param('buildingId') b:string,@CurrentUser() u:SessionUser,@Body() x:Input){
  const r=await this.db.profileChange.updateMany({where:{id:value(x?.id),buildingId:b,userId:u.id,status:{in:['OPEN','VERIFY']}},data:{status:'CANCELLED',proof:null}});
  if(!r.count)reject('این درخواست دیگر باز نیست');return {ok:true};
 }
}
