/** Bank seam. The browser never supplies a verified receipt. A real adapter
 * must obtain it server-to-server using the PSP merchant credentials. */
export type Invoice={id:string;amount:bigint;merchant:string;currency:'IRR'};
export type Receipt=Invoice&{reference:string;status:'SUCCESS'|'FAILED'|'CANCELLED'|'PENDING'};
export interface PaymentProvider {
 start(invoice:Invoice):Promise<{authority:string;url:string}>;
 verify(invoice:Invoice,authority:string):Promise<Receipt>;
}
export async function verifyReturn(provider:PaymentProvider,invoice:Invoice,authority:string){
 if(!authority||!invoice.id||invoice.amount<=0n||!invoice.merchant)throw new Error('Invalid stored invoice');
 try{
  const r=await provider.verify(invoice,authority);
  if(r.id!==invoice.id||r.amount!==invoice.amount||r.currency!=='IRR'||r.merchant!==invoice.merchant||
     (r.status==='SUCCESS'&&!r.reference.trim())||!['SUCCESS','FAILED','CANCELLED','PENDING'].includes(r.status))
   return {status:'PENDING',reference:''} as const;
  return {status:r.status,reference:r.reference};
 }catch{return {status:'PENDING',reference:''} as const}
}
// Only for the TrialOrder store. No access to bank credentials or real settlement.
export class PracticeProvider implements PaymentProvider {
 constructor(private result:Receipt['status']='PENDING'){}
 async start(invoice:Invoice){
  if(invoice.merchant!=='practice')throw new Error('Trial only');
  return {authority:'practice-'+invoice.id,url:'/app/wallet'};
 }
 async verify(invoice:Invoice,authority:string):Promise<Receipt>{
  if(authority!==(await this.start(invoice)).authority)throw new Error('Wrong order');
  return {...invoice,reference:authority,status:this.result};
 }
}
