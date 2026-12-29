import {expect,it} from 'vitest';
import {compareRows} from './reconcile.js';
const p={id:'a',bankReference:'a',amountRial:'90071992547409930',status:'POSTED',entry:{reversedBy:null}};
const a={reference:'a',rial:p.amountRial};
it('never accepts duplicate, unreferenced or reversed lines',()=>{
 expect(compareRows([a,a,{...a,reference:''}],[p]).map(x=>x.state)).toEqual(['duplicate','duplicate','unknown']);
 expect(compareRows([a],[{...p,entry:{reversedBy:{id:'r'}}}])[0].state).toBe('excluded');
});
it('requires a single exact amount and leaves pending payments for human review',()=>{
 expect(compareRows([a],[p,p])[0].state).toBe('ambiguous');
 expect(compareRows([a],[p])[0].state).toBe('posted');
 expect(compareRows([{...a,rial:'90071992547409931'}],[p])[0].state).toBe('difference');
 expect(compareRows([a],[{...p,status:'PENDING',entry:null}])[0].state).toBe('review');
});
