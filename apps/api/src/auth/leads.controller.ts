import { BadRequestException, Body, Controller, Get, Header, HttpException, Ip, Post, ServiceUnavailableException } from '@nestjs/common';
import { Equals, IsIn, IsOptional, IsInt, Length, Matches, Max, Min } from 'class-validator';
import { randomUUID, createHmac } from 'node:crypto';
import { otpCode } from '../common/hash.js';
import { normalizePhone } from '../common/phone.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Public } from './decorators.js';
import { SmsService } from './sms.service.js';

class Contact {
  @Length(10, 16) phone!: string;
  @Equals(true) consent!: boolean;
}
class BuildingContact extends Contact {
  @IsOptional() @IsIn(['price','hall','house']) plan?: string;
  @Length(1, 90) @Matches(/\S/) name!: string;
  @Length(0, 80) area!: string;
  @IsInt() @Min(2) @Max(10000) units!: number;
}

class Application extends BuildingContact {
  @Matches(/^[a-f0-9-]{36}$/) challenge!: string;
  @Matches(/^[0-9]{6}$/) code!: string;
}

function digest(input: string) {
  if (process.env.VERCEL_ENV === 'preview' && process.env.PLATFORM_QA !== 'isolated')
    throw new ServiceUnavailableException();
  const key = process.env.LEAD_OTP_SECRET;
  if (!key || key.length < 32) throw new ServiceUnavailableException();
  return createHmac('sha256', key).update(input).digest('hex');
}

@Public()
@Controller('leads')
export class LeadsController {
  constructor(private db: PrismaService, private sms: SmsService) {}

  @Get('options')
  @Header('Cache-Control', 'no-store')
  options() {
    const env=process.env;
    return { sms: Boolean(env.LEAD_OTP_SECRET && env.LEAD_OTP_SECRET.length>=32 &&
      env.KAVENEGAR_API_KEY?.trim() && env.KAVENEGAR_OTP_TEMPLATE?.trim() &&
      env.SMS_PROVIDER==='kavenegar' && env.KAVENEGAR_ENABLED==='true') };
  }

  // Follow-up only. This endpoint cannot verify a phone, create a user or grant access.
  @Post('callback')
  @Header('Cache-Control','no-store')
  async callback(@Body() body: BuildingContact, @Ip() ip:string) {
    if (process.env.VERCEL_ENV==='preview' && process.env.PLATFORM_QA!=='isolated')
      throw new ServiceUnavailableException();
    const key=process.env.JWT_SECRET;
    if (!key || this.options().sms) throw new ServiceUnavailableException();
    const phone=normalizePhone(body.phone);
    const name=body.name.trim().normalize('NFC');
    const network=createHmac('sha256',key).update('site-callback:'+ip).digest('hex');
    const since=new Date(Date.now()-3600000);
    await this.db.$transaction(async tx=>{
      const table=tx.leadChallenge;
      await table.deleteMany({where:{createdAt:{lt:since}}});
      if(await table.count({where:{network}})>=12)throw new HttpException('بعداً تلاش کنید',429);
      await table.create({data:{id:randomUUID(),phone,network,tries:5,digest:'callback'}});
      if(await tx.siteLead.count({where:{phone,createdAt:{gt:since}}})>=3)return;
      await tx.siteLead.createMany({data:[{id:randomUUID(),phone,name,area:body.area.trim(),plan:body.plan,units:body.units,verified:false}],skipDuplicates:true});
    },{isolationLevel:'Serializable'});
    return {received:true};
  }

  @Post('code')
  @Header('Cache-Control', 'no-store')
  async send(@Body() body: Contact, @Ip() ip: string) {
    const phone = normalizePhone(body.phone);
    const network = digest('ip:' + ip);
    const id = randomUUID();
    const code = otpCode(6);
    const since = (seconds: number) => new Date(Date.now() - seconds * 1000);
    await this.db.$transaction(async tx => {
      const table = tx.leadChallenge;
      await table.deleteMany({where:{createdAt:{lt:since(3600)}}});
      if (await table.count({where:{network,createdAt:{gt:since(900)}}}) >= 15 ||
          await table.count({where:{phone}}) >= 5 ||
          await table.count({where:{phone,createdAt:{gt:since(60)}}}))
        throw new HttpException('کمی بعد دوباره تلاش کنید',429);
      await table.create({data:{id,phone,network,digest:digest(id+code)}});
    }, {isolationLevel:'Serializable'});
    try {
      await this.sms.sendOtp(phone, code);
    } catch (error) {
      // Retain the rate limit record while invalidating the undelivered challenge.
      await this.db.leadChallenge.updateMany({where:{id},data:{tries:5}});
      throw error;
    }
    return { challenge: id };
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  async register(@Body() body: Application) {
    const phone = normalizePhone(body.phone);
    const id = body.challenge;
    const name = body.name.trim().normalize('NFC');
    const lead = await this.db.$transaction(async tx => {
      const used = await tx.leadChallenge.updateMany({
        where:{id,phone,tries:{lt:5},createdAt:{gt:new Date(Date.now()-120000)}},
        data:{tries:{increment:1}},
      });
      if (!used.count) return null;
      const row = await tx.leadChallenge.findUniqueOrThrow({where:{id}});
      if (row.digest !== digest(id+body.code)) return null;
      await tx.leadChallenge.delete({where:{id}});
      const existing = await tx.siteLead.findFirst({where:{phone,name,closed:false}});
      if(existing){
        if(!existing.verified)await tx.siteLead.update({where:{id:existing.id},data:{verified:true,units:body.units,area:body.area.trim(),plan:body.plan}});
        return {id:existing.id,duplicate:existing.verified};
      }
      await tx.siteLead.create({data:{verified:true,id,phone,name,area:body.area.trim(),plan:body.plan,units:body.units}});
      return { id, duplicate:false };
    });
    if (!lead) throw new BadRequestException();
    const tracking = lead.id.slice(0,8).toUpperCase();
    if (!lead.duplicate) await this.sms.notify(phone,'اُرُسی | درخواست شما ثبت شد. کد پیگیری ' + tracking).catch(()=>false);
    return { tracking, duplicate:lead.duplicate };
  }
}

