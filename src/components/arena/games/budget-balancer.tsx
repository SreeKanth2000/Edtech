"use client";

import type { GameProps } from "../engine/types";
import { Sim, type SimEvent, type SimMeter } from "./sim";

const METERS: SimMeter[] = [
  { key: "deficit", label: "Budget deficit (% of GDP)", start: 5, min: 0, max: 10, good: "low", show: (v) => `${v.toFixed(1)}%` },
  { key: "services", label: "Public services", start: 60, min: 0, max: 100, good: "high", show: (v) => `${Math.round(v)}/100` },
  { key: "growth", label: "Growth", start: 2, min: -3, max: 5, good: "high", show: (v) => `${v.toFixed(1)}%` },
  { key: "fairness", label: "Fairness", start: 50, min: 0, max: 100, good: "high", show: (v) => `${Math.round(v)}/100` },
];

/** One budget decision at a time; the target is a deficit under 3% without wrecking services. */
const EVENTS: SimEvent[] = [
  { title: "Income tax", text: "You need more revenue. Which change to income tax?", choices: [
    { text: "A higher rate on top earners only", best: true, effect: { deficit: -0.8, fairness: 10, growth: -0.2 }, why: "A progressive change raises revenue and narrows inequality with a small effect on spending." },
    { text: "Raise the basic rate for everyone", effect: { deficit: -1.5, fairness: -6, growth: -0.8 }, why: "Raises a lot but hits low earners, who spend most of their income, so demand falls." },
    { text: "No change", effect: {}, why: "The deficit stays where it is." },
  ] },
  { title: "Sales tax", text: "Should you raise VAT (sales tax) from 15% to 20%?", choices: [
    { text: "No: keep it, but remove tax breaks that mostly help the richest", best: true, effect: { deficit: -0.6, fairness: 6 }, why: "Indirect taxes are regressive; closing breaks raises money more fairly." },
    { text: "Yes, raise it", effect: { deficit: -1.4, fairness: -10, growth: -0.4 }, why: "Raises a lot but takes a bigger share of poorer households' income." },
  ] },
  { title: "Infrastructure", text: "Engineers say roads and railways need $20bn of repairs.", choices: [
    { text: "Borrow to invest: it raises future capacity", best: true, effect: { deficit: 0.5, growth: 0.8, services: 6 }, why: "Capital spending raises productive potential, which can pay back in future tax revenue." },
    { text: "Cancel it to save money", effect: { deficit: -0.6, growth: -0.5, services: -8 }, why: "Saves now but worn infrastructure slows the economy." },
  ] },
  { title: "Health service", text: "Hospitals warn of long waiting lists.", choices: [
    { text: "Raise health spending, paid for by a tax on tobacco and alcohol", best: true, effect: { services: 10, deficit: 0, fairness: 4 }, why: "Taxing demerit goods funds a merit good, with no rise in the deficit." },
    { text: "Raise spending by borrowing", effect: { services: 10, deficit: 0.8 }, why: "Better services, but a bigger deficit." },
    { text: "Freeze the budget", effect: { services: -10, fairness: -4 }, why: "Waiting lists grow." },
  ] },
  { title: "Recession", text: "The economy shrinks. Tax revenue falls and benefit claims rise.", choices: [
    { text: "Let the deficit rise for now: automatic stabilisers are working", best: true, effect: { deficit: 1, growth: 0.6, fairness: 4 }, why: "In a downturn, cutting spending would deepen it. The deficit should fall as growth returns." },
    { text: "Cut spending hard to hold the deficit", effect: { deficit: -0.3, growth: -1.2, services: -10 }, why: "Austerity in a recession lowers AD and can raise the deficit anyway." },
  ] },
  { title: "Fuel duty", text: "Fuel duty hasn't risen for ten years.", choices: [
    { text: "Raise it and spend part on public transport", best: true, effect: { deficit: -0.5, services: 4 }, why: "Taxes a negative externality and gives people an alternative." },
    { text: "Cut it to help drivers", effect: { deficit: 0.4, fairness: -2 }, why: "Lower revenue and more pollution." },
    { text: "Freeze it again", effect: {}, why: "Nothing changes." },
  ] },
  { title: "Tax evasion", text: "Officials estimate $5bn a year in unpaid tax.", choices: [
    { text: "Hire more tax inspectors", best: true, effect: { deficit: -0.6, fairness: 6 }, why: "Collecting tax already owed raises revenue without raising rates." },
    { text: "Offer an amnesty with no penalties", effect: { deficit: -0.2, fairness: -4 }, why: "Some money comes in but it rewards evasion." },
  ] },
  { title: "Pensions", text: "People are living longer and pension costs are rising.", choices: [
    { text: "Raise the pension age slowly over 15 years", best: true, effect: { deficit: -0.6, fairness: -2 }, why: "A gradual change gives people time to plan and cuts long-run costs." },
    { text: "Cut pensions now", effect: { deficit: -1, fairness: -12 }, why: "Quick savings but hits a group that can't adjust." },
    { text: "Change nothing", effect: { deficit: 0.4 }, why: "Costs keep growing." },
  ] },
  { title: "Corporation tax", text: "Firms lobby for a cut in corporation tax to boost investment.", choices: [
    { text: "Keep the rate but give allowances only for money invested", best: true, effect: { growth: 0.5, deficit: 0.1 }, why: "Targets the tax break at investment, so more of the cost buys growth." },
    { text: "Cut the rate for all firms", effect: { growth: 0.4, deficit: 0.8, fairness: -4 }, why: "Some extra investment, but much of the cut goes to profits." },
  ] },
  { title: "School meals", text: "Campaigners ask for free school meals for every child.", choices: [
    { text: "Free meals for children from low-income families", best: true, effect: { services: 5, fairness: 8, deficit: 0.1 }, why: "Targeting helps those in most need at a fraction of the cost." },
    { text: "Free meals for every child", effect: { services: 6, fairness: 6, deficit: 0.5 }, why: "Simple, but costs more and helps families who don't need it." },
    { text: "No change", effect: { fairness: -2 }, why: "Nothing changes for poorer families." },
  ] },
];

export default function BudgetBalancer(p: GameProps) {
  return <Sim p={p} meters={METERS} events={EVENTS} turns={7} turnLabel="Decision" />;
}
