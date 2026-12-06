/**
 * Normalises an Indian mobile number to E.164 (+91XXXXXXXXXX).
 * Accepts "98765 43210", "+91 98765-43210", "09876543210". Returns null if invalid.
 */
export function toE164India(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

/** "+919876543210" -> "+91 98xxxxxx10" for display. */
export function maskPhone(e164: string): string {
  return e164.replace(/^\+91(\d{2})\d{6}(\d{2})$/, "+91 $1xxxxxx$2");
}
