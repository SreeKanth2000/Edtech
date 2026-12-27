"use client";

import { money } from "./kit";
import type { GameProps } from "../engine/types";
import { Sim, type SimEvent, type SimMeter } from "./sim";

const METERS: SimMeter[] = [
  { key: "cash", label: "Closing bank balance", start: 4000, min: -8000, max: 16000, good: "high", show: money },
  { key: "suppliers", label: "Supplier goodwill", start: 70, min: 0, max: 100, good: "high", show: (v) => `${Math.round(v)}/100` },
];

/** Six months of a small furniture maker's cash flow. */
const EVENTS: SimEvent[] = [
  { title: "Late payer", text: "Your biggest customer owes $6,000 and is 30 days late.", choices: [
    { text: "Chase them politely, then offer 2% off for paying this week", best: true, effect: { cash: 5880 }, why: "A small early-payment discount speeds up receipts: cash in sooner beats profit on paper." },
    { text: "Wait and hope", effect: { cash: 0 }, why: "Trade receivables don't pay the bills." },
    { text: "Take them to court", effect: { cash: -800, suppliers: -2 }, why: "Slow and costly for a first step." },
  ] },
  { title: "Wood bill", text: "A $5,000 timber bill is due. Cash is low this month.", choices: [
    { text: "Ask the supplier for 30 more days, as a loyal customer", best: true, effect: { cash: 0, suppliers: -4 }, why: "Extending trade payables keeps cash in the business; a good relationship makes it possible." },
    { text: "Pay it now from the overdraft", effect: { cash: -5000 }, why: "The bill is paid but the overdraft costs interest." },
    { text: "Ignore it", effect: { suppliers: -25 }, why: "Suppliers may stop selling to you or demand cash up front." },
  ] },
  { title: "New machine", text: "A $9,000 machine would speed up production.", choices: [
    { text: "Lease it for $400 a month", best: true, effect: { cash: -400 }, why: "Leasing avoids a large outflow in a tight month." },
    { text: "Buy it outright", effect: { cash: -9000 }, why: "A big outflow when cash is low risks an overdraft." },
    { text: "Wait until next year", effect: {}, why: "No outflow, no gain." },
  ] },
  { title: "Big order", text: "A hotel orders 40 chairs, paying on delivery in two months. Materials cost $3,000 now.", choices: [
    { text: "Accept and ask for a 30% deposit", best: true, effect: { cash: 1500 }, why: "A deposit funds the materials, so the order doesn't drain cash before you're paid." },
    { text: "Accept with no deposit", effect: { cash: -3000 }, why: "Profitable later, but cash goes out now." },
    { text: "Decline", effect: {}, why: "Missed revenue." },
  ] },
  { title: "Quiet month", text: "Sales are slow. Stock of finished tables is piling up.", choices: [
    { text: "Run a sale to turn stock into cash", best: true, effect: { cash: 3500 }, why: "Inventory ties up cash; selling it, even at a lower margin, frees it." },
    { text: "Keep making tables at full speed", effect: { cash: -2500 }, why: "More stock, more cash tied up." },
  ] },
  { title: "Tax bill", text: "A $4,000 tax payment is due next month.", choices: [
    { text: "Set cash aside each week from now", best: true, effect: { cash: -1000 }, why: "Planning for a known outflow avoids a crisis in the month it's due." },
    { text: "Deal with it when it arrives", effect: { cash: -4000, suppliers: -5 }, why: "A large lump in one month can push you into overdraft." },
  ] },
  { title: "Overdraft", text: "The bank offers to raise your overdraft limit for a fee of $200.", choices: [
    { text: "Take it as a safety net, but don't plan to use it", best: true, effect: { cash: -200 }, why: "An overdraft is for short gaps between receipts and payments." },
    { text: "Use it to buy a van", effect: { cash: -6000 }, why: "Long-term assets should use long-term finance, not an overdraft." },
    { text: "Turn it down", effect: {}, why: "No fee, but no cushion either." },
  ] },
  { title: "Bulk deal", text: "A supplier offers 15% off if you buy six months of glue and screws now, for $2,400.", choices: [
    { text: "Buy one month's worth; cash matters more right now", best: true, effect: { cash: -400 }, why: "A discount isn't worth it if it leaves you short of cash." },
    { text: "Buy the six months", effect: { cash: -2400 }, why: "Saves money in the long run but ties up cash in stock." },
  ] },
];

export default function CashFlowRiver(p: GameProps) {
  return <Sim p={p} meters={METERS} events={EVENTS} turns={6} turnLabel="Month" fail={(m) => (m.cash <= -6000 ? "The bank calls in the overdraft: the boat sinks." : m.suppliers <= 10 ? "Suppliers stop delivering: you can't make anything." : null)} />;
}
