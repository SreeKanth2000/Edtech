/**
 * FREE_ENROLMENT (default "true"): every published course is free to join, and
 * prices and payment are hidden. Set FREE_ENROLMENT=false (build and runtime)
 * to bring back prices and the Razorpay flow; its code stays in place.
 */
export function isFreeEnrolment(): boolean {
  const v = (process.env.FREE_ENROLMENT ?? "true").trim().toLowerCase();
  return !(v === "false" || v === "0" || v === "off" || v === "no");
}
