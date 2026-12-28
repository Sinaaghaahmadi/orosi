import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, Matches, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { SessionUser } from '../auth/auth.service.js';
import { AuditService } from '../common/audit.service.js';
import { lockBuildingLedger } from '../common/locks.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { JournalService } from './journal.service.js';

class Row {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,80}$/) externalId!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{0,80}$/) reference!: string;
  @IsString() @Matches(/^-?[1-9][0-9]{0,23}$/) amount!: string;
}
class Batch {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({each:true}) @Type(()=>Row) rows!: Row[];
}
class Match {
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,80}$/) paymentId!: string;
}
type RecordRow = Row & { paymentId: string | null };
@Controller('buildings/:buildingId/finance')
export class FinanceController {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService, private readonly journal: JournalService) {}

  private enabled() {
    if (process.env.FINANCE_V1 !== 'true') throw new NotFoundException();
  }

  @Get('summary')
  @Roles('MANAGER','ACCOUNTANT','BOARD')
  summary(@Param('buildingId') buildingId: string) {
    this.enabled();
    return this.db.$transaction(async tx => {
      const funds = await this.journal.fundBalances(buildingId, tx);
      const totals = await tx.journalLine.groupBy({ by:['fund','account'], where:{entry:{buildingId}}, _sum:{debitRial:true,creditRial:true} });
      const balances = await tx.journalLine.groupBy({by:['unitId'],where:{entry:{buildingId},account:'receivable',unitId:{not:null}},_sum:{debitRial:true,creditRial:true}});
      const trial = totals.map(t=>({account:t.account,fund:t.fund,debit:String(t._sum.debitRial ?? 0),credit:String(t._sum.creditRial ?? 0)}));
      return { funds, trial, units:balances.map(b=>({unitId:b.unitId,netRial:String(BigInt(String(b._sum.debitRial ?? 0))-BigInt(String(b._sum.creditRial ?? 0)))})) };
    },{isolationLevel:'RepeatableRead'});
  }

  @Post('statement-imports')
  @Roles('ACCOUNTANT')
  upload(@Param('buildingId') buildingId: string,@Body() batch: Batch,@CurrentUser() user: SessionUser) {
    this.enabled();
    return this.db.$transaction(async tx=>{
      await lockBuildingLedger(tx,buildingId);
      let added=0;
      for(const row of batch.rows){
        if(!row) throw new BadRequestException();
        const {externalId,reference,amount}=row;
        const n=await tx.$executeRaw`INSERT INTO "BankImportRow" ("buildingId","externalId","reference","amount","actorId") VALUES (${buildingId},${externalId},${reference},${amount}::numeric,${user.id}) ON CONFLICT DO NOTHING`;
        if(!n){
          const same=await tx.$queryRaw<unknown[]>`SELECT 1 FROM "BankImportRow" WHERE "buildingId"=${buildingId} AND "externalId"=${externalId} AND reference=${reference} AND amount=${amount}::numeric`;
          if(!same.length) throw new ConflictException('شناسه تکراری با اطلاعات متفاوت');
        }
        added+=n;
      }
      if(added) await this.audit.record(tx,{buildingId,actorId:user.id,action:'bank.import',targetType:'Building',targetId:buildingId,payload:{added,ids:batch.rows.map(r=>r.externalId)}});
      return {added,duplicates:batch.rows.length-added};
    },{timeout:30000});
  }

  @Get('reconciliation')
  @Roles('ACCOUNTANT','MANAGER')
  async queue(@Param('buildingId') buildingId: string){
    this.enabled();
    const rows=await this.db.$queryRaw<RecordRow[]>`SELECT "externalId",reference,amount::text,"paymentId" FROM "BankImportRow" LEFT JOIN "BankConfirmation" USING ("buildingId","externalId") WHERE "buildingId"=${buildingId} ORDER BY "BankImportRow"."createdAt" DESC,"externalId"`;
    const payments=await this.db.payment.findMany({where:{buildingId,status:'POSTED',entry:{buildingId,reversedBy:null}},select:{id:true,bankReference:true,amountRial:true}});
    const taken=new Set(rows.map(r=>r.paymentId));
    const valid=new Set(payments.map(p=>p.id));
    return rows.map(r=>{
      const candidates=payments.filter(p=>!taken.has(p.id)&&r.reference&&p.bankReference===r.reference&&p.amountRial.toFixed(0)===r.amount);
      return {...r,status:r.paymentId?(valid.has(r.paymentId)?'MATCHED':'REVERSED'):candidates.length===1?'SUGGESTED':'EXCEPTION',candidates:r.paymentId?[]:candidates.map(p=>p.id)};
    });
  }

  @Post('reconciliation/:externalId/confirm')
  @Roles('ACCOUNTANT')
  confirm(@Param('buildingId') buildingId:string,@Param('externalId') externalId:string,@Body() input:Match,@CurrentUser() user:SessionUser){
    this.enabled();
    return this.db.$transaction(async tx=>{
      await lockBuildingLedger(tx,buildingId);
      const [row]=await tx.$queryRaw<Row[]>`SELECT reference,amount::text FROM "BankImportRow" WHERE "buildingId"=${buildingId} AND "externalId"=${externalId}`;
      if(!row) throw new NotFoundException();
      const p=await tx.payment.findFirst({where:{id:input.paymentId,buildingId,status:'POSTED',entry:{buildingId,reversedBy:null}}});
      if(!p||!row.reference||p.bankReference!==row.reference||p.amountRial.toFixed(0)!==row.amount) throw new ConflictException();
      const n=await tx.$executeRaw`INSERT INTO "BankConfirmation" ("buildingId","externalId","paymentId","actorId") VALUES (${buildingId},${externalId},${p.id},${user.id}) ON CONFLICT DO NOTHING`;
      if(n) await this.audit.record(tx,{buildingId,actorId:user.id,action:'bank.confirm',targetType:'Payment',targetId:p.id,payload:{externalId}});
      else {
        const same=await tx.$queryRaw<unknown[]>`SELECT 1 FROM "BankConfirmation" WHERE "buildingId"=${buildingId} AND "externalId"=${externalId} AND "paymentId"=${p.id}`;
        if(!same.length) throw new ConflictException();
      }
      return {matched:true};
    });
  }
}
