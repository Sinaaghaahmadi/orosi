import {BadRequestException, Body, Controller, ForbiddenException, Get, HttpException, Param, Post, Req, UseGuards} from '@nestjs/common';
import type {Request} from 'express';
import {PrismaService} from '../prisma/prisma.service.js';
import type {Prisma} from '../generated/prisma/client.js';
import type {Role} from '../generated/prisma/enums.js';
import {CurrentRoles,CurrentUser,Public,Roles} from './decorators.js';
import type {SessionUser} from './auth.service.js';
import {PlatformGuard} from './platform.controller.js';
import {normalizePhone} from '../common/phone.js';
import {sha256} from '../common/hash.js';
import {TrialWallet} from './trial-wallet.js';
type Input=Record<string,unknown>;
function str(v:unknown,max=120,min=1){
 if(typeof v!=='string'||v.trim().length<min||v.trim().length>max)throw new BadRequestException('اطلاعات را کامل و در محدودهٔ مجاز وارد کنید');
 return v.trim();
}
function one(v:unknown,items:string[]){
 const value=str(v);
 if(!items.includes(value))throw new BadRequestException('انتخاب معتبر نیست');
 return value;
}
function partyData(x:Input){
 const sector=one(x?.sector,['RESIDENTIAL','BUSINESS']),party=one(x?.party,['PERSON','COMPANY']);
 const nationalId=party==='COMPANY'?str(x.nationalId,11,11).replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)%16)):'';
 if(nationalId&&!/^\d{11}$/.test(nationalId))throw new BadRequestException('شناسهٔ ملی شرکت باید ۱۱ رقم باشد');
 return {sector,party,nationalId,representative:str(x.representative),name:str(x.name)};
}
async function lock(tx:Prisma.TransactionClient,key:string){
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
const recent=(minutes:number)=>new Date(Date.now()-minutes*60000);
@Public()
@Controller('service-interest')
export class Intake{
 constructor(private db:PrismaService){}
 @Post()
 async create(@Body() x:Input,@Req() req:Request){
  const base=partyData(x), phone=normalizePhone(str(x.phone,25)), count=x.count;
  if(typeof count!=='number'||!Number.isInteger(count)||count<1||count>50000||x.consent!==true)throw new BadRequestException('تعداد واحد یا رضایت تماس را بررسی کنید');
  const company=base.party==='COMPANY'?str(x.company):'',district=str(x.district??'',100,0);
  const id='interest:'+sha256(req.ip||'local')+':'+Math.floor(Date.now()/600000);
  return this.db.$transaction(async tx=>{
   await lock(tx,id);
   if(await tx.dispatchLog.count({where:{userId:id}})>=12)throw new HttpException('کمی بعد دوباره تلاش کنید',429);
   await tx.dispatchLog.create({data:{userId:id,buildingId:'public',template:'interest'}});
   await lock(tx,'lead:'+phone);
   const data={...base,phone,count,company,district};
   const found=await tx.serviceLead.findFirst({where:{...data,createdAt:{gt:recent(15)}}});
   if(!found&&await tx.serviceLead.count({where:{phone,createdAt:{gt:recent(60)}}})>=5)throw new HttpException('بعداً تلاش کنید',429);
   const saved=found??await tx.serviceLead.create({data:{...data,status:'NEW',note:''}});
   return {code:saved.id.slice(-10).toUpperCase()};
  });
 }
}
const destinations=['MANAGER','ACCOUNTANT','LOBBY','TECHNICIAN','PLATFORM'];
const templates:Record<string,string>={
 due:'لطفاً ماندهٔ شارژ واحد را در حساب خود بررسی کنید و در صورت وجود بدهی، پرداخت را انجام دهید.',
 receipt:'لطفاً برای تکمیل بررسی، شماره پیگیری واریز را در بخش حساب واحد ثبت کنید.',
 check:'صورت‌حساب خود را بررسی کنید و در صورت مغایرت، برای حسابداری تیکت بفرستید.'
};
function routes(roles:Role[]):string[]{
 return [...new Set([...roles,...(roles.includes('STAFF')?['LOBBY','TECHNICIAN']:[]),...(roles.includes('ADMIN')?['MANAGER']:[])])].filter(r=>destinations.includes(r));
}
async function thread(db:PrismaService,id:string,scope:{buildingId?:string;destination?:string},u?:SessionUser,roles:Role[]=[]){
 const ticket=await db.supportCase.findFirst({where:{id,...scope}});
 if(!ticket||(u&&ticket.userId!==u.id&&!routes(roles).includes(ticket.destination)))throw new ForbiddenException();
 return ticket;
}
async function answer(db:PrismaService,x:Input,scope:{buildingId?:string;destination?:string},u?:SessionUser,roles:Role[]=[]){
 const ticket=await thread(db,str(x?.id),scope,u,roles);
 const mine=u?.id===ticket.userId;
 const close=x.close===true;
 const body=close?'گفت‌وگو بسته شد':str(x.body,1800);
 return db.$transaction(async tx=>{
   const updated=await tx.supportCase.updateMany({where:{id:ticket.id,status:{not:'CLOSED'}},data:{status:close?'CLOSED':mine?'OPEN':'ANSWERED'}});
   if(!updated.count)throw new BadRequestException('تیکت بسته است');
   await tx.supportLine.create({data:{ticketId:ticket.id,actor:u?.id??'platform',label:mine?'درخواست‌کننده':u?'پاسخ واحد مسئول':'پشتیبانی ارسی',body}});
   if(mine&&!close&&ticket.destination!=='PLATFORM'){
    const members=await tx.membership.findMany({where:{buildingId:ticket.buildingId,userId:{not:ticket.userId}},select:{userId:true,role:true}});
    const ids=[...new Set(members.filter(m=>routes([m.role]).includes(ticket.destination)).map(m=>m.userId))];
    if(ids.length)await tx.notification.createMany({data:ids.map(userId=>({buildingId:ticket.buildingId,userId,kind:'notice',title:'ادامهٔ تیکت',body:ticket.subject,link:'/support'}))});
   }
   if(!mine)await tx.notification.create({data:{buildingId:ticket.buildingId,userId:ticket.userId,title:close?'تیکت بسته شد':'پاسخ تیکت',body:ticket.subject,kind:'notice',link:'/support'}});
   return {ok:true};
 });
}
async function lines(db:PrismaService,id:string){
 return db.supportLine.findMany({where:{ticketId:id},orderBy:[{createdAt:'asc'},{id:'asc'}],select:{id:true,label:true,body:true,createdAt:true}});
}
@Public()
@UseGuards(PlatformGuard)
@Controller('platform/services')
export class Operations{
 constructor(private db:PrismaService){}
 @Get()
 async queue(){
   const leads=await this.db.serviceLead.findMany({where:{status:{not:'DONE'}},orderBy:{createdAt:'asc'},take:100});
   const closed=await this.db.serviceLead.findMany({where:{status:'DONE'},orderBy:{updatedAt:'desc'},take:20});
   const tickets=await this.db.supportCase.findMany({where:{destination:'PLATFORM',status:{not:'CLOSED'}},orderBy:[{status:'desc'},{updatedAt:'desc'}],take:100});
   const buildings=await this.db.building.findMany({where:{id:{in:tickets.map(t=>t.buildingId)}},select:{id:true,name:true}});
   return {leads:[...leads,...closed],tickets:tickets.map(t=>({...t,building:buildings.find(b=>b.id===t.buildingId)?.name}))};
 }
 @Post('lead')
 change(@Body() x:Input){
   return this.db.serviceLead.update({where:{id:str(x?.id)},data:{status:one(x.status,['NEW','CONTACT','DONE']),note:str(x.note,600,0)},select:{id:true}});
 }
 @Get('ticket/:id')
 async detail(@Param('id') id:string){await thread(this.db,id,{destination:'PLATFORM'});return lines(this.db,id)}
 @Post('reply')
 reply(@Body() x:Input){return answer(this.db,x,{destination:'PLATFORM'})}
}
@Controller('buildings/:buildingId/services')
export class MemberServices{
 constructor(private db:PrismaService){}
 @Get('tickets')
 async list(@Param('buildingId') buildingId:string,@CurrentUser() u:SessionUser,@CurrentRoles() roles:Role[]){
   const staff=await this.db.membership.findMany({where:{buildingId,userId:{not:u.id}},select:{role:true}});
   const available=[...new Set(['PLATFORM',...routes(staff.map(s=>s.role))])];
   const tickets=await this.db.supportCase.findMany({where:{buildingId,OR:[{userId:u.id},{destination:{in:routes(roles)}}]},orderBy:{updatedAt:'desc'},take:150});
   return {available,tickets:tickets.map(({userId,...t})=>({...t,mine:userId===u.id}))};
 }
 @Post('tickets')
 async open(@Param('buildingId') buildingId:string,@CurrentUser() u:SessionUser,@Body() x:Input){
   const destination=one(x?.destination,destinations),subject=str(x.subject,90),body=str(x.body,1800);
   return this.db.$transaction(async tx=>{
    await lock(tx,'ticket:'+u.id);
    if(await tx.supportCase.count({where:{userId:u.id,createdAt:{gt:recent(10)}}})>=10)throw new HttpException('کمی بعد تلاش کنید',429);
    const recipients=destination==='PLATFORM'?[]:[...new Set((await tx.membership.findMany({where:{buildingId,userId:{not:u.id}},select:{userId:true,role:true}})).filter(m=>routes([m.role]).includes(destination)).map(m=>m.userId))];
    if(!recipients.length&&destination!=='PLATFORM')throw new BadRequestException('در این ساختمان گیرنده‌ای برای این مقصد نیست');
    const t=await tx.supportCase.create({data:{buildingId,userId:u.id,destination,subject,status:'OPEN'}});
    await tx.supportLine.create({data:{ticketId:t.id,actor:u.id,label:'درخواست‌کننده · '+(u.displayName||'عضو ساختمان'),body}});
    if(recipients.length)await tx.notification.createMany({data:recipients.map(userId=>({buildingId,userId,kind:'notice',title:'تیکت جدید',body:subject,link:'/support'}))});
    return {id:t.id};
   });
 }
 @Get('tickets/:id')
 async detail(@Param('buildingId') buildingId:string,@Param('id') id:string,@CurrentUser() u:SessionUser,@CurrentRoles() roles:Role[]){
   await thread(this.db,id,{buildingId},u,roles);return lines(this.db,id);
 }
 @Post('reply')
 reply(@Param('buildingId') buildingId:string,@Body() x:Input,@CurrentUser() u:SessionUser,@CurrentRoles() roles:Role[]){
   return answer(this.db,x,{buildingId},u,roles);
 }
 @Get('party')
 async parties(@Param('buildingId') buildingId:string,@CurrentUser() u:SessionUser){
   return {sector:(await this.db.building.findUnique({where:{id:buildingId},select:{sector:true}}))?.sector,items:await this.db.unitParty.findMany({where:{buildingId,userId:u.id}})};
 }
 @Post('party')
 async register(@Param('buildingId') buildingId:string,@CurrentUser() u:SessionUser,@Body() x:Input){
   const data=partyData(x),unitId=str(x.unitId);
   if(!await this.db.membership.findFirst({where:{buildingId,userId:u.id,unitId}}))throw new ForbiddenException();
   const b=await this.db.building.findUnique({where:{id:buildingId},select:{sector:true}});
   if(b?.sector&&b.sector!==data.sector)throw new BadRequestException('نوع ساختمان با ثبت مدیر سازگار نیست');
   return this.db.unitParty.upsert({where:{unitId_userId:{unitId,userId:u.id}},create:{buildingId,userId:u.id,unitId,...data},update:data});
 }
 @Roles('ACCOUNTANT','MANAGER')
 @Get('audience')
 async audience(@Param('buildingId') buildingId:string){
   const units=await this.db.unit.findMany({where:{buildingId},select:{id:true,number:true,memberships:{where:{role:{in:['OWNER','TENANT','PROXY']}},select:{user:{select:{id:true,displayName:true}}}}},orderBy:{number:'asc'}});
   return {templates,units:units.map(unit=>({id:unit.id,number:unit.number,people:Array.from(new Map(unit.memberships.map(m=>[m.user.id,m.user])).values())}))};
 }
 @Roles('ACCOUNTANT','MANAGER')
 @Post('notify')
 async send(@Param('buildingId') buildingId:string,@CurrentUser() u:SessionUser,@Body() x:Input){
   const template=one(x?.template,Object.keys(templates));
   if(!Array.isArray(x.people)||!x.people.length||x.people.length>500)throw new BadRequestException('گیرندگان را بررسی کنید');
   const ids=[...new Set(x.people.map(v=>str(v)))];
   return this.db.$transaction(async tx=>{
    await lock(tx,'notice:'+u.id);
    const members=await tx.membership.findMany({where:{buildingId,unitId:{not:null},role:{in:['OWNER','TENANT','PROXY']},userId:{in:ids}},select:{userId:true}});
    if(new Set(members.map(m=>m.userId)).size!==ids.length)throw new ForbiddenException();
    if(await tx.dispatchLog.count({where:{buildingId,userId:u.id,template,createdAt:{gt:recent(1)}}}))throw new HttpException('ارسال دوباره پس از یک دقیقه',429);
    await tx.dispatchLog.create({data:{buildingId,userId:u.id,template}});
    return tx.notification.createMany({data:ids.map(userId=>({buildingId,userId,kind:'notice',title:'پیام حسابداری',body:templates[template],link:'/dues'}))});
   });
 }
 @Get('wallet/summary')
 async balance(@Param('buildingId') buildingId:string,@CurrentUser() u:SessionUser){
 const where={buildingId,userId:u.id,status:'SUCCESS'} as const;
 const [top,all]=await Promise.all([this.db.trialOrder.aggregate({where:{...where,kind:'TOPUP'},_sum:{amount:true}}),this.db.trialOrder.aggregate({where,_sum:{amount:true,spent:true,reward:true}})]);
 const used=all._sum.spent??0n;
 return {cash:String(2n*(top._sum.amount??0n)-(all._sum.amount??0n)+used),bonus:String((all._sum.reward??0n)-used)}
 }
 @Get('wallet')
 wallet(@Param('buildingId') b:string,@CurrentUser() u:SessionUser){return new TrialWallet(this.db,b,u.id).view()}
 @Post('wallet')
 act(@Param('buildingId') b:string,@CurrentUser() u:SessionUser,@Body() x:Input){return new TrialWallet(this.db,b,u.id).act(x)}
}
