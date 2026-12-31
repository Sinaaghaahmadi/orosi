import {describe,expect,it} from 'vitest';
import {trialReward} from './trial-wallet.js';
import {fixedCodeAllowed} from './demo-code.js';
describe('isolated rewards',()=>{
 it('keeps the main demo option restricted to sample buildings only',()=>{
  const env={NODE_ENV:'production',VERCEL_ENV:'production',DEMO_MODE:'true'};
  expect(fixedCodeAllowed(env,['example-tower'])).toBe(true);
  expect(fixedCodeAllowed(env,['example-tower','real-tower'])).toBe(false);
  expect(fixedCodeAllowed(env,[])).toBe(false);
  expect(fixedCodeAllowed({...env,DEMO_MODE:'false'},['example-tower'])).toBe(false);
 });
 it('does not reward gifts, late payments or fractions of rials',()=>{
  expect(trialReward(10000n,'EARLY',10000n,0n)).toBe(0n);
  expect(trialReward(10000n,'EARLY',2000n,0n)).toBe(160n);
  expect(trialReward(10000n,'PAY',0n,0n)).toBe(0n);
  expect(trialReward(199n,'TOPUP',0n,0n)).toBe(1n);
 });
 it('caps cumulative reward',()=>{
  expect(trialReward(99999999999n,'TOPUP',0n,495000n)).toBe(5000n);
  expect(trialReward(10000n,'EARLY',0n,500000n)).toBe(0n);
 });
});

import {PracticeProvider,verifyReturn,type Invoice} from './gateway.js';
it('requires matching provider evidence, never treating timeouts as success',async()=>{
 const invoice:Invoice={id:'1',merchant:'practice',amount:50000n,currency:'IRR'};
 const provider=new PracticeProvider('SUCCESS');
 const {authority}=await provider.start(invoice);
 expect((await verifyReturn(provider,invoice,authority)).status).toBe('SUCCESS');
 expect((await verifyReturn(provider,invoice,'other')).status).toBe('PENDING');
 for(const patch of [{id:'wrong'},{amount:1n},{merchant:'another'},{reference:''}]){
  const wrong={start:provider.start,verify:async()=>({...await provider.verify(invoice,authority),...patch})};
  expect((await verifyReturn(wrong,invoice,authority)).status).toBe('PENDING');
 }
});
