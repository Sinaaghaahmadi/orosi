import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { allocateByWeight } from '../common/money.js';
import { ChargesService } from '../journal/charges.service.js';
import { JournalService } from '../journal/journal.service.js';
import { refreshUnitStatements } from '../statements/statement-status.js';
import { PeriodsService } from './periods.service.js';

it.runIf(process.env.GITHUB_ACTIONS === 'true' && process.env.DATABASE_URL === 'postgresql://orosi:orosi@localhost:5432/orosi?schema=public')(
  'reconciles bulk bills, voids, partial payment, settlement and reversal in disposable PostgreSQL', async () => {
    const db = new PrismaService();
    const audit = new AuditService(db);
    const journal = new JournalService(db, audit);
    const periods = new PeriodsService(db, audit);
    try {
      const {id: buildingId} = await db.building.create({data:{name:'Billing QA',slug:'qa-'+randomUUID()}});
      const {id: actor} = await db.user.create({data:{phone:'+989999000731'}});
      const {id: periodId} = await db.fiscalPeriod.create({data:{buildingId,year:1410,month:1}});
      const areas = [80,100,120];
      const units = await Promise.all(areas.map((areaM2,i) => db.unit.create({data:{buildingId,areaM2,number:String(i+1),floor:1}})));
      const fund = 'OPERATING' as const;
      const charge = (amount: bigint) => journal.post({
        buildingId,periodId,kind:'CHARGE',createdById:actor,memo:'QA',
        lines:[...allocateByWeight(amount, areas.map(BigInt)).map((debitRial,i) =>
          ({fund,account:'receivable',unitId:units[i].id,debitRial})),{fund,account:'charges',creditRial:amount}],
      });
      const voided = await charge(6000n);
      await journal.reverse(buildingId,voided.id,periodId,'QA cancellation',actor);
      await charge(3000n);
      expect((await periods.close(buildingId,1410,1,actor)).statementsIssued).toBe(3);
      await expect(periods.close(buildingId,1410,1,actor)).rejects.toMatchObject({status:409});
      await periods.publish(buildingId,1410,1,actor);
      const bills = await db.statement.findMany({where:{buildingId},orderBy:{amountRial:'asc'}});
      expect(bills.map(b=>String(b.amountRial))).toEqual(['800','1000','1200']);
      const next = await db.fiscalPeriod.findFirstOrThrow({where:{buildingId,month:2}});
      const unitId = units[0].id;
      const status = async () => (await db.statement.findFirstOrThrow({where:{unitId}})).status;
      const pay = (amount:bigint) => db.$transaction(async tx => {
        const payment = await journal.post({buildingId,periodId:next.id,createdById:actor,kind:'PAYMENT',memo:'QA',
          lines:[{fund,account:'bank',debitRial:amount},{fund,account:'receivable',unitId,creditRial:amount}]},tx);
        await refreshUnitStatements(tx,unitId);
        return payment;
      });
      expect(await status()).toBe('DUE');
      await pay(300n);
      expect(await status()).toBe('PARTIAL');
      const final = await pay(500n);
      expect(await status()).toBe('PAID');
      expect((await journal.fundBalances(buildingId)).OPERATING).toBe('800');
      await journal.reverse(buildingId,final.id,next.id,'QA reversal',actor);
      expect(await status()).toBe('PARTIAL');
      expect((await journal.fundBalances(buildingId)).OPERATING).toBe('300');
      const charges=new ChargesService(db,journal);
      const plan={year:1410,month:2,dueDay:15,method:'people' as const,operatingTotalRial:'3000',reservePerUnitRial:'200',
        shares:units.slice(0,2).map((u,i)=>({unitId:u.id,count:i+1,owner:25,reserveOwner:100}))};
      const {previewId}=await charges.preview(buildingId,plan);
      await expect(charges.issueMonthlyCharges(buildingId,{...plan,previewId,operatingTotalRial:'4000'},actor)).rejects.toMatchObject({status:409});
      const posted=await charges.issueMonthlyCharges(buildingId,{...plan,previewId},actor);
      expect(posted.units.map(u=>u.amountRial)).toEqual(['1200','2200']);
      await expect(charges.issueMonthlyCharges(buildingId,{...plan,previewId},actor)).rejects.toMatchObject({status:409});
      expect((await charges.checklist(buildingId)).billed).toBe(2);
      expect((await periods.close(buildingId,1410,2,actor)).statementsIssued).toBe(2);
      const bill=await db.statement.findFirstOrThrow({where:{periodId:next.id,unitId}});
      expect(bill.lines).toEqual(expect.arrayContaining([
        expect.objectContaining({basis:'1 نفر',split:{owner:'250',tenant:'750',percent:25}}),
        expect.objectContaining({split:{owner:'200',tenant:'0',percent:100}}),
      ]));
      await db.unit.createMany({data:Array.from({length:497},(_,i)=>({buildingId,number:String(i+4),areaM2:'100',floor:2}))});
      const large={...plan,month:3,method:'equal' as const,shares:undefined,operatingTotalRial:'5000000'};
      const preview=await charges.preview(buildingId,large);
      const batch=await charges.issueMonthlyCharges(buildingId,{...large,previewId:preview.previewId},actor);
      expect(batch.units).toHaveLength(500);
      expect((await periods.close(buildingId,1410,3,actor)).statementsIssued).toBe(500);
      const amounts=await db.statement.aggregate({where:{periodId:batch.periodId},_sum:{amountRial:true}});
      expect(String(amounts._sum.amountRial)).toBe(preview.total);
    } finally { await db.$disconnect(); }
  }, 120000);
