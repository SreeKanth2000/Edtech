import type { Subject } from "./content";

/** Each subject's zone in the Brain Arena world. */
export const ZONE: Record<Subject, { name: string; kind: "city" | "tower" | "vault"; tint: string; line: string }> = {
  economics: { name: "Economics City", kind: "city", tint: "#2f80ff", line: "Markets, the central bank and the factories. Every game here runs on economics." },
  business: { name: "Business Tower", kind: "tower", tint: "#ff6b5e", line: "Offices, the launch pad and the shop floor. Play your way through business." },
  accounting: { name: "Accounting Vault", kind: "vault", tint: "#3dd6a3", line: "Ledgers, safes and coin stacks. Make the numbers balance." },
};
