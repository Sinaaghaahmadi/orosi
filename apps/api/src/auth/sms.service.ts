import { Injectable, Logger } from '@nestjs/common';

/**
 * SMS gateway seam. Replace `send` with the chosen provider (Kavenegar, SMS.ir, …).
 * The OTP template must be approved by the provider before production.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  async sendOtp(phone: string, code: string): Promise<void> {
    if (process.env.NODE_ENV === 'production' && !process.env.SMS_PROVIDER && process.env.DEMO_MODE !== 'true') {
      throw new Error('SMS_PROVIDER is not configured');
    }
    // Development: the code goes to the server log only.
    this.logger.log(`OTP for ${phone}: ${code}`);
  }

  /**
   * A short notice (request status, booking turn). Best effort: a notice that cannot be sent never fails the change
   * that caused it. Development and demo: the text goes to the server log only.
   */
  async notify(phone: string, text: string): Promise<boolean> {
    try {
      this.logger.log(`SMS to ${phone}: ${text}`);
      return true;
    } catch {
      return false;
    }
  }
}
