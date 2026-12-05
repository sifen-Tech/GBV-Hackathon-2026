export interface SmsProvider {
  sendSms(phoneNumber: string, message: string): Promise<void>;
  sendVerificationCode(phoneNumber: string, code: string): Promise<void>;
}

/**
 * Development stub SMS provider.
 * Real SMS delivery requires configuring a live provider (e.g., Twilio, Africa's Talking).
 */
export class ConsoleSmsProvider implements SmsProvider {
  async sendSms(phoneNumber: string, message: string): Promise<void> {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "SMS provider is not configured for production delivery.",
      );
    }

    const masked =
      phoneNumber.length > 4
        ? `${"*".repeat(phoneNumber.length - 4)}${phoneNumber.slice(-4)}`
        : "****";
    console.info(`[SMS DEV STUB] To ${masked}: ${message}`);
  }

  async sendVerificationCode(phoneNumber: string, code: string): Promise<void> {
    await this.sendSms(
      phoneNumber,
      `Your SafeLink verification code is: ${code}. It expires in 10 minutes.`,
    );
  }
}

let activeSmsProvider: SmsProvider = new ConsoleSmsProvider();

export function getSmsProvider(): SmsProvider {
  return activeSmsProvider;
}

export function setSmsProvider(provider: SmsProvider): void {
  activeSmsProvider = provider;
}
