import {describe,expect,it} from 'vitest';
import {trialReward} from '../src/auth/trial-wallet.js';
import {fixedCodeAllowed} from '../src/auth/demo-code.js';
describe('isolated rewards',()=>{
 it('does not let a published demo code enter Vercel production',()=>{
  expect(fixedCodeAllowed({NODE_ENV:'production',VERCEL_ENV:'production',DEMO_MODE:'true'},['example-tower'])).toBe(false);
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
