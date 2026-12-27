"use client";

import { money } from "./kit";
import type { GameProps } from "../engine/types";
import { Sim, type SimEvent, type SimMeter } from "./sim";

const METERS: SimMeter[] = [
  { key: "value", label: "Portfolio value", start: 10000, min: 6000, max: 16000, good: "high", show: money },
  { key: "risk", label: "Risk taken", start: 40, min: 0, max: 100, good: "low", show: (v) => `${Math.round(v)}/100` },
];

/** Made-up firms and headlines; the best call follows the economics of each one. */
const EVENTS: SimEvent[] = [
  { title: "SunPower Ltd", text: "The government announces big subsidies for solar panels.", choices: [
    { text: "Buy SunPower shares", best: true, effect: { value: 900, risk: 5 }, why: "A subsidy lowers costs and raises supply and sales: expected profits rise." },
    { text: "Sell SunPower shares", effect: { value: -500 }, why: "The subsidy helps the firm; selling misses the rise." },
    { text: "Hold", effect: { value: 200 }, why: "Safe, but the news favours buying." },
  ] },
  { title: "Bank rates", text: "The central bank raises interest rates by 1 percentage point.", choices: [
    { text: "Sell shares in HomeBuild, a house builder", best: true, effect: { value: 700, risk: -5 }, why: "Higher rates make mortgages dearer, so demand for new homes falls." },
    { text: "Buy HomeBuild", effect: { value: -800, risk: 10 }, why: "Housing demand usually falls when borrowing costs rise." },
    { text: "Hold", effect: { value: -200 }, why: "The rate rise is bad news for house builders." },
  ] },
  { title: "Cocoa crop", text: "Bad weather destroys a third of the world cocoa crop.", choices: [
    { text: "Sell ChocoCo, a chocolate maker", best: true, effect: { value: 600 }, why: "A key input gets dearer, squeezing the firm's margins." },
    { text: "Buy ChocoCo", effect: { value: -700, risk: 10 }, why: "Higher input costs lower profits." },
    { text: "Hold", effect: { value: -300 }, why: "Costs are rising for the firm." },
  ] },
  { title: "Currency falls", text: "Your country's currency falls 10%. ExportTech sells 80% of its goods abroad.", choices: [
    { text: "Buy ExportTech", best: true, effect: { value: 800, risk: 5 }, why: "A weaker currency makes its exports cheaper abroad, so sales should rise." },
    { text: "Sell ExportTech", effect: { value: -600 }, why: "Exporters usually gain from depreciation." },
    { text: "Hold", effect: { value: 200 }, why: "The news favours exporters." },
  ] },
  { title: "Recession fears", text: "Forecasts show a recession next year. LuxCars sells high-end sports cars.", choices: [
    { text: "Sell LuxCars and buy shares in a supermarket chain", best: true, effect: { value: 900, risk: -10 }, why: "Luxury goods have high income elasticity; necessities hold up in a downturn." },
    { text: "Buy more LuxCars", effect: { value: -1200, risk: 15 }, why: "Demand for luxuries falls fastest when incomes fall." },
    { text: "Hold everything", effect: { value: -400 }, why: "A recession is predictable bad news for luxury sellers." },
  ] },
  { title: "Merger", text: "Two of the three phone networks agree to merge. Regulators haven't ruled yet.", choices: [
    { text: "Hold and wait for the ruling", best: true, effect: { value: 300, risk: -5 }, why: "Competition authorities may block a merger that creates a dominant firm; it's too uncertain to bet on." },
    { text: "Buy heavily now", effect: { value: -600, risk: 20 }, why: "If the merger is blocked, the share price falls back." },
    { text: "Sell all phone shares", effect: { value: -200 }, why: "An overreaction to uncertain news." },
  ] },
  { title: "Sugar tax", text: "A new tax is announced on sugary drinks. FizzCo makes only fizzy drinks.", choices: [
    { text: "Sell FizzCo", best: true, effect: { value: 700 }, why: "An indirect tax raises prices and cuts demand for the taxed good." },
    { text: "Buy FizzCo", effect: { value: -700, risk: 10 }, why: "Demand for its products is set to fall." },
    { text: "Hold", effect: { value: -300 }, why: "The tax hits its only product." },
  ] },
  { title: "Diversify?", text: "All your money is in one tech firm that has doubled this year.", choices: [
    { text: "Sell some and spread it across different industries", best: true, effect: { value: 400, risk: -20 }, why: "Diversification lowers risk: one firm's bad news hurts less." },
    { text: "Put in more money: it's on a roll", effect: { value: -900, risk: 20 }, why: "Past rises don't guarantee future ones; concentration is risky." },
    { text: "Sell everything", effect: { value: 100, risk: -10 }, why: "Locks in gains but leaves you out of the market." },
  ] },
  { title: "Oil price falls", text: "Oil prices fall by half. SkyHigh is an airline.", choices: [
    { text: "Buy SkyHigh", best: true, effect: { value: 800, risk: 5 }, why: "Fuel is a big cost for airlines, so cheaper oil lifts profits." },
    { text: "Sell SkyHigh", effect: { value: -600 }, why: "Lower costs are good news for airlines." },
    { text: "Hold", effect: { value: 200 }, why: "The news helps the firm." },
  ] },
  { title: "Minimum wage", text: "The minimum wage rises 15%. QuickBurger employs thousands of low-paid staff.", choices: [
    { text: "Sell QuickBurger", best: true, effect: { value: 500 }, why: "Labour costs rise sharply for firms that rely on minimum-wage staff." },
    { text: "Buy QuickBurger", effect: { value: -600, risk: 10 }, why: "Higher wage costs squeeze profits." },
    { text: "Hold", effect: { value: -200 }, why: "Costs go up for the firm." },
  ] },
];

export default function StockMarket(p: GameProps) {
  return <Sim p={p} meters={METERS} events={EVENTS} turns={8} turnLabel="Day" />;
}
