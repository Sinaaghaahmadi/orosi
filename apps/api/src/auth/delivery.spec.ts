import { afterEach, expect, it, vi } from 'vitest';
import { SmsService } from './sms.service.js';
import { fixedCodeAllowed } from './demo-code.js';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('does not silently succeed without delivery, even in a demo build', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('DEMO_MODE', 'true');
  vi.stubEnv('KAVENEGAR_ENABLED', 'false');
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  await expect(new SmsService().sendOtp('test', '000000')).rejects.toMatchObject({ status: 503 });
  expect(send).not.toHaveBeenCalled();
  expect(fixedCodeAllowed({}, ['demo-test'])).toBe(false);
  expect(fixedCodeAllowed({DEMO_MODE:'true'}, ['demo-test'])).toBe(true);
  expect(fixedCodeAllowed({DEMO_MODE:'true'}, ['demo-test','live'])).toBe(false);
});

it('checks acceptance by the OTP provider', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('KAVENEGAR_ENABLED', 'true');
  vi.stubEnv('SMS_PROVIDER', 'kavenegar');
  vi.stubEnv('KAVENEGAR_API_KEY', 'fake');
  vi.stubEnv('KAVENEGAR_OTP_TEMPLATE', 'fake');
  const send = vi.fn().mockResolvedValueOnce(Response.json({return:{status:400}}))
    .mockResolvedValueOnce(Response.json({return:{status:200}}));
  vi.stubGlobal('fetch', send);
  const sms = new SmsService();
  await expect(sms.sendOtp('test', '000000')).rejects.toMatchObject({status:503});
  await expect(sms.sendOtp('test', '000000')).resolves.toBeUndefined();
});

it('sends service notices only through a configured line and handles provider rejection',async()=>{
  vi.stubEnv('SMS_PROVIDER','kavenegar');
  vi.stubEnv('KAVENEGAR_ENABLED','true');
  vi.stubEnv('KAVENEGAR_API_KEY','fake');
  vi.stubEnv('KAVENEGAR_SENDER','');
  const send=vi.fn().mockResolvedValueOnce(Response.json({return:{status:400}}))
    .mockResolvedValueOnce(Response.json({return:{status:200}}));
  vi.stubGlobal('fetch',send);
  const sms=new SmsService();
  expect(await sms.notify('test','notice')).toBe(false);
  expect(send).not.toHaveBeenCalled();
  vi.stubEnv('KAVENEGAR_SENDER','fake');
  expect(await sms.notify('test','notice')).toBe(false);
  expect(await sms.notify('test','notice')).toBe(true);
});
