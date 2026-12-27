"use client";

import type { GameProps } from "../engine/types";
import { Sim, type SimEvent, type SimMeter } from "./sim";

const pc = (v: number) => `${v.toFixed(1)}%`;
const METERS: SimMeter[] = [
  { key: "growth", label: "Real GDP growth", start: 2, min: -4, max: 6, good: "high", show: pc },
  { key: "inflation", label: "Inflation", start: 3, min: 0, max: 12, good: "low", show: pc },
  { key: "unemployment", label: "Unemployment", start: 5, min: 2, max: 14, good: "low", show: pc },
  { key: "approval", label: "Voter approval", start: 55, min: 0, max: 100, good: "high", show: (v) => `${Math.round(v)}%` },
];

/** Original yearly events for a made-up city economy. One response in each is the textbook best. */
const EVENTS: SimEvent[] = [
  { title: "Oil shock", text: "World oil prices double. Costs jump for every firm in the city and inflation starts climbing.", choices: [
    { text: "Hold interest rates and explain the rise is temporary", best: true, effect: { inflation: 1.5, growth: -0.8, approval: -3 }, why: "A supply shock pushes prices up and output down at once. Raising rates would deepen the slowdown; holding lets it pass if expectations stay anchored." },
    { text: "Raise interest rates sharply", effect: { inflation: 0.5, growth: -2, unemployment: 1.5, approval: -10 }, why: "Tight money fights inflation but on top of a supply shock it crushes output and jobs." },
    { text: "Cap fuel prices by law", effect: { inflation: 0.6, growth: -1, approval: 5 }, why: "A maximum price below the market price causes shortages and queues." },
  ] },
  { title: "Recession", text: "Consumer spending falls for two quarters in a row. Shops are closing.", choices: [
    { text: "Cut interest rates and raise infrastructure spending", best: true, effect: { growth: 2, unemployment: -1.2, inflation: 0.6, approval: 8 }, why: "Expansionary monetary and fiscal policy raise aggregate demand when there is spare capacity." },
    { text: "Raise taxes to balance the budget", effect: { growth: -1.5, unemployment: 1.5, approval: -10 }, why: "Contractionary fiscal policy in a recession lowers AD further." },
    { text: "Do nothing and let the market adjust", effect: { growth: -0.5, unemployment: 1, approval: -6 }, why: "Markets may adjust in the long run, but unemployment rises meanwhile." },
  ] },
  { title: "Boom", text: "Demand is racing ahead of capacity. Firms can't hire fast enough and prices are rising.", choices: [
    { text: "Raise interest rates gradually", best: true, effect: { inflation: -1.5, growth: -0.8, approval: -2 }, why: "Contractionary monetary policy cools demand-pull inflation." },
    { text: "Cut income tax to reward workers", effect: { inflation: 1.8, growth: 0.6, approval: 6 }, why: "More spending power adds to AD when the economy is already overheating." },
    { text: "Print money to fund new projects", effect: { inflation: 3, growth: 0.3, approval: -4 }, why: "More money chasing the same output feeds inflation." },
  ] },
  { title: "Skills gap", text: "Factories report vacancies they can't fill: workers don't have the right skills.", choices: [
    { text: "Fund training schemes and apprenticeships", best: true, effect: { unemployment: -1.2, growth: 0.8, approval: 4 }, why: "A supply-side policy cuts structural unemployment and raises productive capacity (shifts LRAS right)." },
    { text: "Increase unemployment benefits", effect: { unemployment: 0.3, approval: 3 }, why: "Helps those out of work but doesn't close the skills gap." },
    { text: "Cut interest rates", effect: { inflation: 0.8, approval: 1 }, why: "More demand can't fix a mismatch of skills." },
  ] },
  { title: "Election year", text: "Voters want lower taxes, but the budget deficit is already large.", choices: [
    { text: "Small targeted tax cuts for low earners, funded by closing loopholes", best: true, effect: { approval: 8, growth: 0.3 }, why: "Keeps the budget neutral while low earners, who spend more of each extra dollar, get the help." },
    { text: "Big tax cuts for everyone, funded by borrowing", effect: { approval: 12, inflation: 1, growth: 0.5 }, why: "Popular now, but more borrowing and demand risk inflation and higher debt interest." },
    { text: "Raise taxes to cut the deficit", effect: { approval: -12, growth: -0.8 }, why: "Sound for the long term, but painful before a vote and it lowers demand." },
  ] },
  { title: "Currency slump", text: "The city's currency falls 15% against its trading partners.", choices: [
    { text: "Back exporters to win new orders while watching import prices", best: true, effect: { growth: 1, inflation: 0.8, unemployment: -0.5, approval: 2 }, why: "A weaker currency makes exports cheaper abroad; imported inflation is the cost to watch." },
    { text: "Ban imports to protect the currency", effect: { inflation: 1.5, growth: -1, approval: -6 }, why: "Bans invite retaliation and raise prices for consumers and firms." },
    { text: "Spend reserves to push the currency back up", effect: { approval: -2 }, why: "Intervention drains reserves and rarely lasts against the market." },
  ] },
  { title: "Monopoly", text: "One firm now controls 80% of the city's broadband market and prices are rising.", choices: [
    { text: "Refer it to the competition authority and open the network to rivals", best: true, effect: { inflation: -0.3, growth: 0.4, approval: 6 }, why: "Competition policy lowers barriers to entry so prices fall and output rises." },
    { text: "Nationalise it at once", effect: { approval: 2, growth: -0.4 }, why: "Possible, but costly and slow; it removes the profit motive to invest." },
    { text: "Leave it: it's earning its profits", effect: { approval: -6, inflation: 0.3 }, why: "Monopoly power leads to higher prices and less output than in a competitive market." },
  ] },
  { title: "Pollution", text: "A chemical plant's smoke is harming residents' health. The plant employs 2,000 people.", choices: [
    { text: "Tax each tonne of emissions", best: true, effect: { approval: 4, growth: -0.2 }, why: "A tax equal to the external cost internalises it: the plant pays for the harm and cuts output to the socially optimal level." },
    { text: "Close the plant", effect: { unemployment: 1.2, growth: -0.8, approval: -4 }, why: "Ends the harm but also all of the benefits; usually far beyond the optimal cut." },
    { text: "Ignore it: jobs matter more", effect: { approval: -8 }, why: "Over-production of a demerit good leaves a welfare loss." },
  ] },
  { title: "Housing crunch", text: "Rents are rising fast because few new homes are being built.", choices: [
    { text: "Release land and speed up planning for new homes", best: true, effect: { inflation: -0.4, growth: 0.6, approval: 6 }, why: "Raising supply tackles the cause and lowers rents in the long run." },
    { text: "Freeze rents at today's level", effect: { approval: 8, growth: -0.4 }, why: "A rent ceiling helps tenants now but reduces the supply of rentals over time." },
    { text: "Give buyers a subsidy", effect: { inflation: 0.6, approval: 3 }, why: "Raising demand without raising supply mostly pushes prices higher." },
  ] },
  { title: "Productivity", text: "Output per worker has barely grown for five years.", choices: [
    { text: "Tax breaks for firms that invest in new technology", best: true, effect: { growth: 1.2, inflation: -0.3, approval: 2 }, why: "Investment raises productive capacity: a supply-side gain that lifts growth without inflation." },
    { text: "Raise the minimum wage sharply", effect: { unemployment: 0.8, approval: 5 }, why: "Higher pay doesn't by itself raise output per worker and may cost jobs." },
    { text: "Cut interest rates to zero", effect: { inflation: 1, growth: 0.3 }, why: "Short-term demand boost; productivity is a supply problem." },
  ] },
];

export default function MarketMayor(p: GameProps) {
  return <Sim p={p} meters={METERS} events={EVENTS} turns={8} turnLabel="Year" fail={(m) => (m.approval <= 15 ? "The voters have had enough: you lose the election." : null)} />;
}
