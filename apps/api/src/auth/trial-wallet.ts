import {PracticeProvider,verifyReturn,type Receipt} from './gateway.js';
import {BadRequestException, ForbiddenException} from '@nestjs/common';
import type {Prisma} from '../generated/prisma/client.js';
import type {PrismaService} from '../prisma/prisma.service.js';

// Deliberately separate from the real bank, journal, receipts and payable balance.
export function trialReward(amount:bigint,kind:string,spent:bigint,earned:bigint){
 const remaining=500000n-earned;
 if(remaining<=0n)return 0n;
 const reward=(amount-spent)*(kind==='TOPUP'?1n:kind==='EARLY'?2n:0n)/100n;
 return reward<remaining?reward:remaining;
}
export class TrialWallet{
 constructor(private db:PrismaService,private buildingId:string,private userId:string){}
 private async state(tx:Prisma.TransactionClient){
  const where={buildingId:this.buildingId,userId:this.userId};
  const rows=await tx.trialOrder.findMany({where,orderBy:{createdAt:'desc'}});
  let cash=0n,earned=0n,used=0n;
  const paid=new Map<string,bigint>();
  for(const r of rows){
   if(r.status!=='SUCCESS')continue;
   earned+=r.reward;used+=r.spent;
   if(r.kind==='TOPUP')cash+=r.amount;
   else{cash-=r.amount-r.spent;paid.set(r.unitId,(paid.get(r.unitId)??0n)+r.amount)}
  }
  return {cash,earned,bonus:earned-used,rows,paid};
 }
 async view(){
  const {cash,earned,bonus,rows,paid}=await this.db.$transaction(tx=>this.state(tx));
  return {paid:Object.fromEntries([...paid].map(([k,v])=>[k,String(v)])),cash:String(cash),bonus:String(bonus),earned:String(earned),rows:rows.slice(0,30).map(r=>({...r,amount:String(r.amount),spent:String(r.spent),reward:String(r.reward)}))};
 }
 async act(x:Record<string,unknown>){
  const buildingId=this.buildingId,userId=this.userId;
  return this.db.$transaction(async tx=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'wallet:'+userId}))`;
   const {cash,bonus,earned,paid,rows}=await this.state(tx);
   if(x?.orderId){
    const order=rows.find(r=>r.id===x.orderId);
    if(!order)throw new ForbiddenException();
    if(order.status!=='PENDING')return {id:order.id,status:order.status};
    if(order.kind!=='TOPUP'||!['SUCCESS','FAILED','CANCELLED','PENDING'].includes(String(x.outcome))||typeof x.outcome!=='string')throw new BadRequestException();
    const gateway=new PracticeProvider(Date.now()-order.createdAt.getTime()>900000?'CANCELLED':x.outcome as Receipt['status']);
    const invoice={id:order.id,amount:order.amount,merchant:'practice',currency:'IRR' as const};
    const {status}=await verifyReturn(gateway,invoice,'practice-'+order.id);
    const reward=status==='SUCCESS'?trialReward(order.amount,order.kind,0n,earned):0n;
    return tx.trialOrder.update({where:{id:order.id},data:{status,reward},select:{id:true,status:true}});
   }
   const key=x?.clientKey,unitId=x?.unitId;
   if(typeof key!=='string'||!/^[a-z0-9-]{16,60}$/i.test(key)||typeof unitId!=='string')throw new BadRequestException();
   const existing=rows.find(r=>r.clientKey===key);
   if(existing){
    if(existing.unitId!==unitId||String(existing.amount)!==x.amount||(existing.kind==='TOPUP'?'TOPUP':'PAY')!==x.kind)throw new BadRequestException('شناسه عملیات تکراری است');
    return {id:existing.id,status:existing.status};
   }
   if(!await tx.membership.findFirst({where:{userId,buildingId,unitId,role:{in:['OWNER','TENANT','PROXY']}}}))throw new ForbiddenException();
   if(rows.filter(r=>Date.now()-r.createdAt.getTime()<60000).length>=12)throw new BadRequestException('کمی بعد دوباره تلاش کنید');
   if(typeof x.amount!=='string'||!/^\d{1,12}$/.test(x.amount)||BigInt(x.amount)<=0n||!['TOPUP','PAY'].includes(String(x.kind)))throw new BadRequestException('مبلغ معتبر نیست');
   const amount=BigInt(x.amount);
   let kind='TOPUP',status='PENDING',spent=0n;
   if(x.kind==='PAY'){
    const a=await tx.journalLine.aggregate({where:{unitId,account:'receivable',entry:{buildingId}},_sum:{debitRial:true,creditRial:true}});
    const already=paid.get(unitId)??0n;
    const owed=BigInt(a._sum.debitRial?.toString()??0)-BigInt(a._sum.creditRial?.toString()??0)-already;
    if(amount>owed||amount>cash+bonus)throw new BadRequestException('مبلغ از بدهی باقی‌ماندهٔ آزمایشی یا موجودی بیشتر است');
    const first=await tx.statement.findFirst({where:{unitId,buildingId,status:{not:'PAID'}},orderBy:{dueDate:'asc'}});
    kind=first&&first.dueDate>new Date()&&amount===owed?'EARLY':'PAY';
    status='SUCCESS';spent=amount<bonus?amount:bonus;
   }else if(x.kind!=='TOPUP'||amount<10000n)throw new BadRequestException('حداقل شارژ هزار تومان است');
   const reward=trialReward(amount,kind,spent,earned);
   const saved=await tx.trialOrder.create({data:{buildingId,userId,unitId,clientKey:key,kind,amount,reward:status==='PENDING'?0n:reward,spent,status},select:{id:true,status:true}});
   if(status==='PENDING')await new PracticeProvider().start({id:saved.id,amount,currency:'IRR',merchant:'practice'});
   return saved;
  });
 }
}
