export type BankRow={reference:string;rial:string};
export type Candidate={id:string;bankReference:string;amountRial:{toString():string};status:string;entry:{reversedBy:{id:string}|null}|null};
export function compareRows(rows:BankRow[],payments:Candidate[]){
 const refs=new Map<string,number>();
 for(const x of rows)refs.set(x.reference,(refs.get(x.reference)||0)+1);
 return rows.map(({reference,rial})=>{
  const hits=payments.filter(p=>p.bankReference===reference);
  const x=hits[0];
  const state=!reference?'unknown':refs.get(reference)!>1?'duplicate':!hits.length?'unknown':hits.length>1?'ambiguous':x.entry?.reversedBy||x.status==='REJECTED'?'excluded':String(x.amountRial)!==rial?'difference':x.status==='POSTED'&&x.entry?'posted':'review';
  return {reference,rial,state,paymentId:state==='review'||state==='posted'?x.id:null}
 })
}
