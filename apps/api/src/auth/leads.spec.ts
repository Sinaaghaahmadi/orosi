import { expect, it, vi } from 'vitest';
import { LeadsController } from './leads.controller.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SmsService } from './sms.service.js';

it('keeps enquiry codes separate, verifies before saving and rejects replay',async()=>{
  vi.stubEnv('LEAD_OTP_SECRET','x'.repeat(40));
  try{
    let row:{digest:string}|null=null;
    let pin='';
    const create=vi.fn();
    const db={
      $transaction:(run:(tx:unknown)=>unknown)=>run(db),
      leadChallenge:{
        count:()=>0,deleteMany:()=>0,
        create:({data}:{data:{digest:string}})=>{row=data},
        updateMany:()=>({count:row?1:0}),findUniqueOrThrow:()=>row,
        delete:()=>{row=null},
      },
      siteLead:{findFirst:()=>null,create},
    };
    const sms={sendOtp:async(_phone:string,code:string)=>{pin=code},notify:async()=>true};
    const c=new LeadsController(db as unknown as PrismaService,sms as unknown as SmsService);
    const contact={phone:'09121234567',consent:true as const};
    const {challenge}=await c.send(contact,'127.0.0.1');
    const data={...contact,challenge,name:'رویال',units:64,plan:'hall',area:'',code:pin};
    await expect(c.register({...data,code:'wrong'})).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
    expect((await c.register(data)).tracking).toHaveLength(8);
    await expect(c.register(data)).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({data:expect.objectContaining({plan:'hall'})});
  }finally{vi.unstubAllEnvs()}
});

it('retains the selected plan on callback requests without verifying the phone',async()=>{
  vi.stubEnv('JWT_SECRET','x'.repeat(40));
  vi.stubEnv('KAVENEGAR_ENABLED','false');
  vi.stubEnv('VERCEL_ENV','production');
  try {
    const createMany=vi.fn();
    const db={
      $transaction:(run:(tx:unknown)=>unknown)=>run(db),
      leadChallenge:{count:()=>0,deleteMany:()=>0,create:vi.fn()},
      siteLead:{count:()=>0,createMany},
    };
    const c=new LeadsController(db as unknown as PrismaService,{} as SmsService);
    await c.callback({phone:'09121234567',consent:true,name:'نمونه',area:'',units:32,plan:'hall'},'127.0.0.1');
    expect(createMany).toHaveBeenCalledWith({data:[expect.objectContaining({plan:'hall',verified:false})],skipDuplicates:true});
  } finally {vi.unstubAllEnvs()}
});
