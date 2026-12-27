"use client";

import { money } from "./kit";
import type { GameProps } from "../engine/types";
import { Sim, type SimEvent, type SimMeter } from "./sim";

const METERS: SimMeter[] = [
  { key: "cash", label: "Cash in the bank", start: 20000, min: -10000, max: 60000, good: "high", show: money },
  { key: "profit", label: "Profit this year", start: 0, min: -30000, max: 40000, good: "high", show: money },
  { key: "reputation", label: "Reputation", start: 50, min: 0, max: 100, good: "high", show: (v) => `${Math.round(v)}/100` },
  { key: "morale", label: "Staff morale", start: 60, min: 0, max: 100, good: "high", show: (v) => `${Math.round(v)}/100` },
];

/** A small café-bakery, one decision a month. Original events. */
const EVENTS: SimEvent[] = [
  { title: "A big order", text: "A local office wants 500 sandwiches a week, paid 60 days after delivery.", choices: [
    { text: "Take it, but ask for 30-day terms and part payment up front", best: true, effect: { profit: 6000, cash: 1000, reputation: 4 }, why: "Good profit without draining cash: negotiating credit terms protects cash flow." },
    { text: "Take it on their terms", effect: { profit: 6000, cash: -6000, morale: -5 }, why: "Profitable, but you pay for ingredients now and wait 60 days: a cash flow squeeze." },
    { text: "Turn it down", effect: { reputation: -2 }, why: "Safe, but you miss profitable growth." },
  ] },
  { title: "Rival opens", text: "A chain café opens across the road with lower prices.", choices: [
    { text: "Stress what makes you different: fresh bakes, local, a loyalty card", best: true, effect: { profit: 1000, reputation: 6 }, why: "Product differentiation lets a small firm compete on more than price." },
    { text: "Cut prices below theirs", effect: { profit: -5000, cash: -3000 }, why: "A price war with a bigger firm with lower unit costs is hard to win." },
    { text: "Do nothing", effect: { profit: -3000, cash: -2000 }, why: "Customers drift to the new option." },
  ] },
  { title: "Oven breaks", text: "Your main oven fails. A new one costs $8,000.", choices: [
    { text: "Lease a new oven monthly", best: true, effect: { cash: -800, profit: -1500 }, why: "Leasing spreads the cost and keeps cash for running the business." },
    { text: "Buy it outright from cash", effect: { cash: -8000 }, why: "You own the asset, but cash drops sharply." },
    { text: "Put it on an overdraft", effect: { cash: -8000, profit: -1200 }, why: "An overdraft is short-term finance; using it for a long-term asset is expensive." },
  ] },
  { title: "Tired team", text: "Staff are working long shifts and two are thinking of leaving.", choices: [
    { text: "Hire a part-timer and give staff a say in the rota", best: true, effect: { morale: 18, profit: -2000 }, why: "Non-financial motivation (involvement, fair hours) plus cover keeps the team." },
    { text: "Offer a one-off bonus", effect: { morale: 6, cash: -2000, profit: -2000 }, why: "Money helps briefly but doesn't fix overwork." },
    { text: "Tell them to cope", effect: { morale: -20, reputation: -4 }, why: "Staff turnover costs more in hiring and training." },
  ] },
  { title: "Viral review", text: "A food blogger posts a glowing review. Queues are out of the door.", choices: [
    { text: "Extend hours for a month and track what sells", best: true, effect: { profit: 7000, cash: 6000, reputation: 5, morale: -4 }, why: "Matching supply to a demand spike, while learning from the data." },
    { text: "Raise prices 30% straight away", effect: { profit: 3000, reputation: -8 }, why: "Short-term gain; it can look like profiteering and lose the new fans." },
    { text: "Ignore it", effect: { reputation: -2 }, why: "Demand you can't serve becomes lost sales." },
  ] },
  { title: "Ingredient prices", text: "The price of butter and flour rises 20%.", choices: [
    { text: "Raise prices a little on items where customers are less price-sensitive", best: true, effect: { profit: 500, reputation: -1 }, why: "Where demand is price inelastic, a small rise protects the margin without losing many sales." },
    { text: "Use cheaper ingredients", effect: { profit: 1500, reputation: -10 }, why: "Saves costs but quality and reputation suffer." },
    { text: "Absorb it all", effect: { profit: -3000, cash: -2000 }, why: "Margins shrink on every sale." },
  ] },
  { title: "Expansion", text: "A second shop space is available in the next town.", choices: [
    { text: "Test it with a market stall there first", best: true, effect: { profit: 1500, reputation: 3, cash: -1000 }, why: "Market research before a big investment reduces risk." },
    { text: "Sign a five-year lease now", effect: { cash: -12000, profit: -4000 }, why: "Big fixed costs before you know demand is a gamble." },
    { text: "Not yet", effect: {}, why: "Safe, but may miss an opportunity." },
  ] },
  { title: "Online orders", text: "A delivery app offers to list you for 30% commission.", choices: [
    { text: "List a small menu of high-margin items only", best: true, effect: { profit: 3000, cash: 2000, reputation: 3 }, why: "New customers, and only items whose contribution covers the commission." },
    { text: "List the whole menu", effect: { profit: -1000, reputation: 4 }, why: "Some low-margin items now sell at a loss." },
    { text: "Refuse", effect: {}, why: "No new channel, no extra sales." },
  ] },
  { title: "Health inspection", text: "An inspector is due next week. Some kitchen equipment is old.", choices: [
    { text: "Fix it now and train staff on hygiene", best: true, effect: { cash: -1500, profit: -1500, reputation: 6 }, why: "Meeting legal standards protects the business's reputation and licence." },
    { text: "Hope it passes", effect: { reputation: -15, profit: -4000 }, why: "A poor rating is public and drives customers away." },
  ] },
  { title: "Slow month", text: "January sales drop 40%, as they do every year.", choices: [
    { text: "Run a soup and bread deal, plan staff hours around the quiet weeks", best: true, effect: { profit: 1000, cash: 1000 }, why: "Managing seasonal demand: promotions plus flexible costs." },
    { text: "Close for the month", effect: { profit: -2000, reputation: -4, morale: -6 }, why: "Fixed costs like rent still have to be paid." },
    { text: "Keep everything as normal", effect: { profit: -2500, cash: -2500 }, why: "Same costs, fewer sales." },
  ] },
];

export default function RunTheBusiness(p: GameProps) {
  return <Sim p={p} meters={METERS} events={EVENTS} turns={8} turnLabel="Month" fail={(m) => (m.cash <= -10000 ? "The bank won't extend your overdraft. You've run out of cash." : null)} />;
}
