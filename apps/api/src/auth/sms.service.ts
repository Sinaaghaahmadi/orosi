import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

/**
 * SMS gateway seam. Replace `send` with the chosen provider (Kavenegar, SMS.ir, …).
 * The OTP template must be approved by the provider before production.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  async sendOtp(phone: string, code: string): Promise<void> {
    if(process.env.OROSI_LAB==='yes')throw new ServiceUnavailableException('فقط حساب‌های نمونه در دسترس‌اند');
    if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') return;
    const key = process.env.KAVENEGAR_API_KEY;
    const template = process.env.KAVENEGAR_OTP_TEMPLATE;
    if (process.env.SMS_PROVIDER === 'kavenegar' && process.env.KAVENEGAR_ENABLED === 'true' && key?.trim() && template?.trim()) {
      try {
        const response = await fetch('https://api.kavenegar.com/v1/' + encodeURIComponent(key) + '/verify/lookup.json', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
          body: new URLSearchParams({ receptor: phone.replace(/^\+98/, '0'), token: code, template }),
        });
        if (response.ok && (await response.json() as { return?: { status: number } }).return?.status === 200) return;
      } catch {
        // Never log provider URLs, response bodies, phone numbers or codes.
      }
    }
    this.logger.error('OTP delivery unavailable or rejected');
    throw new ServiceUnavailableException('ارسال پیامک ورود ممکن نشد. لطفاً کمی بعد دوباره تلاش کنید.');
  }

  /**
   * A short notice (request status, booking turn). Best effort: a notice that cannot be sent never fails the change
   * that caused it. Dormant by default. No logging of phone numbers or message bodies.
   */
  async notify(phone: string, text: string): Promise<boolean> {
    try {
      if(process.env.OROSI_LAB==='yes')return false;
      if (process.env.SMS_PROVIDER !== 'kavenegar' || process.env.KAVENEGAR_ENABLED !== 'true') return false;
      const key=process.env.KAVENEGAR_API_KEY, sender=process.env.KAVENEGAR_SENDER;
      if(!key?.trim() || !sender?.trim() || !text.trim()) return false;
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
