/** GST on online courses in India (Sep 2026). Prices are stored GST-inclusive, in paise. */
export const GST_RATE = 0.18;

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

/** 149900 -> "₹1,499". Drops ".00" for whole rupees. */
export function formatINR(paise: number): string {
  return inr.format(paise / 100).replace(/\.00$/, "");
}

/** Splits a GST-inclusive amount into base and GST, in paise (GST rounded to the paisa). */
export function splitGst(inclusivePaise: number) {
  const base = Math.round(inclusivePaise / (1 + GST_RATE));
  return { basePaise: base, gstPaise: inclusivePaise - base };
}
