/**
 * FREE_ENROLMENT (default "true"): every course is free to join (also one still being prepared), and
 * prices and payment are hidden. Set FREE_ENROLMENT=false (build and runtime)
 * to bring back prices and the Razorpay flow; its code stays in place.
 */
export function isFreeEnrolment(): boolean {
  const v = (process.env.FREE_ENROLMENT ?? "true").trim().toLowerCase();
  return !(v === "false" || v === "0" || v === "off" || v === "no");
}
