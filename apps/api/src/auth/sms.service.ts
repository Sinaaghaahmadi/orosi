import { Injectable, Logger } from '@nestjs/common';

/**
 * SMS gateway seam. Replace `send` with the chosen provider (Kavenegar, SMS.ir, …).
 * The OTP template must be approved by the provider before production.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  async sendOtp(_phone: string, _code: string): Promise<void> {
    if (process.env.NODE_ENV === 'production' && !process.env.SMS_PROVIDER && process.env.DEMO_MODE !== 'true') {
      throw new Error('SMS_PROVIDER is not configured');
    }
    // Development: the code goes to the server log only.
    if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') this.logger.debug('OTP generated');
  }

  /**
   * A short notice (request status, booking turn). Best effort: a notice that cannot be sent never fails the change
   * that caused it. Dormant by default. No logging of phone numbers or message bodies.
   */
  async notify(phone: string, text: string): Promise<boolean> {
    try {
      if (process.env.SMS_PROVIDER !== 'kavenegar' || process.env.KAVENEGAR_ENABLED !== 'true') return false;
      const key=process.env.KAVENEGAR_API_KEY, sender=process.env.KAVENEGAR_SENDER;
      if(!key || !sender || !text.trim()) return false;
      const result=await fetch('https://api.kavenegar.com/v1/'+encodeURIComponent(key)+'/sms/send.json',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
        body:new URLSearchParams({receptor:phone.replace(/^\+98/,'0'),sender,message:text})
      });
      if(!result.ok) return false;
      const data=await result.json() as {return?:{status:number}};
      return data.return?.status===200;
    } catch {
      return false;
    }
  }
}
