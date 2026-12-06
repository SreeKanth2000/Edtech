import "server-only";

import { serverEnv } from "@/lib/env";

/**
 * Sends an OTP by SMS through MSG91 (DLT-registered template required in India).
 * Without MSG91 keys (local development) the code is printed to the server
 * console instead, so the flow can be tested end to end.
 */
export async function sendOtpSms(phoneE164: string, code: string): Promise<void> {
  const authKey = serverEnv.msg91AuthKey();
  const templateId = serverEnv.msg91TemplateId();

  if (!authKey || !templateId) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMS is not configured: set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID.");
    }
    console.info(`[dev sms] OTP for ${phoneE164}: ${code}`);
    return;
  }

  const res = await fetch("https://control.msg91.com/api/v5/flow", {
    method: "POST",
    headers: { authkey: authKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      template_id: templateId,
      recipients: [{ mobiles: phoneE164.replace("+", ""), otp: code }],
    }),
  });
  if (!res.ok) throw new Error(`MSG91 responded ${res.status}`);
}
