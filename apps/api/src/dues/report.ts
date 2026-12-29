import type {PrismaService} from '../prisma/prisma.service.js';
export async function financeReport(db:PrismaService,buildingId:string){
 return db.$transaction(async tx=>{
 const where={buildingId};
 const trial=await tx.journalLine.groupBy({by:['fund','account'],where:{entry:where},_sum:{debitRial:true,creditRial:true}});
 const units=await tx.journalLine.groupBy({by:['unitId'],where:{entry:where,unit:where,account:'receivable'},_sum:{debitRial:true,creditRial:true}});
 const open=await tx.statement.findMany({where:{buildingId,status:{not:'PAID'}},orderBy:{dueDate:'asc'},distinct:['unitId'],select:{unitId:true,dueDate:true}});
 const dates=new Map(open.map(x=>[x.unitId,+x.dueDate]));
 const ages=[0n,0n,0n,0n,0n];
 let credit=0n;
 for(const u of units){
   const balance=BigInt(String(u._sum.debitRial??0))-BigInt(String(u._sum.creditRial??0));
   if(balance<0n){credit-=balance;continue}
   const due=dates.get(u.unitId!);
   const days=due===undefined?0:Math.ceil((Date.now()-due)/86400000);
   ages[due===undefined?4:days<=0?0:days<=30?1:days<=90?2:3]+=balance;
 }
 const commitments=await tx.expense.groupBy({by:['fund','category','status'],where:{buildingId,status:{in:['PENDING','APPROVED']}},_sum:{amountRial:true}});
 return {trial:trial.map(x=>({fund:x.fund,account:x.account,debit:String(x._sum.debitRial??0),credit:String(x._sum.creditRial??0)})),ages:ages.map(String),credit:String(credit),commitments:commitments.map(x=>({fund:x.fund,category:x.category,status:x.status,amount:String(x._sum.amountRial??0)}))};
 },{isolationLevel:'RepeatableRead'});
}
