"use client";

import { useEffect, useState } from "react";
import { shuffle } from "@/lib/arena/content";
import type { GameProps } from "../engine/types";
import { between, Feedback, money, pick } from "./kit";

/**
 * Each invoice has exactly one wrong figure: a line total, the subtotal, the trade discount, the
 * sales tax or the total. Tap it. Six invoices, three lives.
 */
const ITEMS = [["Desk chairs", 45, 120], ["Printer paper (box)", 6, 40], ["Laptop stands", 25, 60], ["Whiteboards", 30, 90], ["Desk lamps", 12, 35], ["Filing cabinets", 60, 150], ["Ink cartridges", 8, 30], ["Notebooks (pack)", 3, 12]] as const;
const SELLERS = ["Bright Office Supplies", "Northgate Wholesale", "Papercraft Trading", "Ledger & Co."];

type Row = { key: string; label: string; value: number; right: number; note: string };
type Invoice = { seller: string; rows: Row[]; wrong: string; discount: number; tax: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

function invoice(rnd: () => number): Invoice {
  const lines = shuffle([...ITEMS], rnd).slice(0, 3).map(([name, lo, hi]) => ({ name, qty: between(rnd, 2, 20), price: between(rnd, lo, hi) }));
  const discount = pick(rnd, [0, 5, 10, 15, 20]);
  const tax = pick(rnd, [5, 10, 15, 20]);
  const keys = ["l0", "l1", "l2", "sub", ...(discount ? ["disc"] : []), "tax", "total"];
  const wrong = pick(rnd, keys);
  // Later figures are worked out from the figures shown, so exactly one figure is out of line.
  const slip = (key: string, right: number, alt?: number) => {
    if (key !== wrong) return right;
    if (alt != null && alt !== right && rnd() < 0.6) return alt;
    if (right >= 100 && rnd() < 0.4) {
      const t = String(Math.round(right));
      const v = Number(t.slice(0, -2) + t.at(-1) + t.at(-2));
      if (v !== right) return v;
    }
    return r2(right + pick(rnd, [-1, 1]) * Math.max(10, Math.round(right * 0.1)));
  };
  const rows: Row[] = lines.map((l, i) => {
    const right = l.qty * l.price;
    return { key: `l${i}`, label: `${l.qty} × ${l.name} @ ${money(l.price)}`, value: slip(`l${i}`, right), right, note: `${l.qty} × ${money(l.price)} = ${money(right)}` };
  });
  const sumShown = rows.reduce((t, r) => t + r.value, 0);
  const sub = slip("sub", sumShown);
  rows.push({ key: "sub", label: "Subtotal", value: sub, right: sumShown, note: `The line totals add up to ${money(sumShown)}` });
  let net = sub;
  if (discount) {
    const right = r2((sub * discount) / 100);
    const d = slip("disc", right);
    rows.push({ key: "disc", label: `Trade discount ${discount}%`, value: d, right, note: `${discount}% of ${money(sub)} = ${money(right)}` });
    net = r2(sub - d);
  }
  const taxRight = r2((net * tax) / 100);
  const taxShown = slip("tax", taxRight, discount ? r2((sub * tax) / 100) : undefined); // a classic slip: tax before the discount
  rows.push({ key: "tax", label: `Sales tax ${tax}%`, value: taxShown, right: taxRight, note: `${tax}% of ${money(net)}${discount ? " (after the discount)" : ""} = ${money(taxRight)}` });
  const totalRight = r2(net + taxShown);
  rows.push({ key: "total", label: "Total due", value: slip("total", totalRight), right: totalRight, note: `${money(net)} + ${money(taxShown)} = ${money(totalRight)}` });
  return { seller: pick(rnd, SELLERS), rows, wrong, discount, tax };
}

export default function InvoiceInspector(p: GameProps) {
  const total = 6;
  const [n, setN] = useState(0);
  const [inv, setInv] = useState(() => invoice(p.rnd));
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => p.round.setup({ lives: 3, seconds: 180 }), [p.round]);
  const bad = inv.rows.find((r) => r.key === inv.wrong)!;

  const tap = (key: string, el: HTMLElement) => {
    if (picked) return;
    setPicked(key);
    if (key === inv.wrong) p.round.right(null, el, 200);
    else p.round.wrong(null, el, bad.label, true);
  };
  const next = () => {
    setPicked(null);
    if (p.round.s.phase !== "play") return;
    if (n + 1 >= total) return p.round.finish({ won: true });
    setInv(invoice(p.rnd));
    setN(n + 1);
  };

  return (
    <div key={n} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <p className="flex justify-between text-sm font-semibold text-muted tabular-nums">
        <span>Invoice {n + 1} of {total}</span>
        <span>Tap the wrong figure</span>
      </p>
      <div className="rounded-2xl border-2 border-line bg-surface">
        <p className="border-b border-line px-4 py-3 font-display text-lg text-ink">
          Invoice from {inv.seller}
        </p>
        <ul>
          {inv.rows.map((row) => {
            const state = picked ? (row.key === inv.wrong ? "right" : row.key === picked ? "wrong" : "dim") : undefined;
            return (
              <li key={row.key} className="border-b border-line last:border-0">
                <button type="button" disabled={Boolean(picked)} onClick={(e) => tap(row.key, e.currentTarget)} data-state={state} className={`arena-choice flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left ${row.key === "total" ? "font-display text-lg" : "font-semibold"} text-ink`}>
                  <span className="text-pretty">{row.label}</span>
                  <span className="tabular-nums">{money(row.value)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {picked && (
        <div className="space-y-3">
          <Feedback good={picked === inv.wrong} text={`The wrong figure was "${bad.label}": it shows ${money(bad.value)}. ${bad.note}.`} />
          <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            {n + 1 >= total ? "See how you did" : "Next invoice"}
          </button>
        </div>
      )}
    </div>
  );
}
