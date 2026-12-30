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
    const data={...contact,challenge,name:'رویال',units:64,area:'',code:pin};
    await expect(c.register({...data,code:'wrong'})).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
    expect((await c.register(data)).tracking).toHaveLength(8);
    await expect(c.register(data)).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  }finally{vi.unstubAllEnvs()}
});
