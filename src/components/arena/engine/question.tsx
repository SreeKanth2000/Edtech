"use client";

import { useEffect, useRef, useState } from "react";
import { promptText, shuffle, type Item } from "@/lib/arena/content";

/**
 * The shared question card used by every choice game: multiple choice, true or false, fill the gap
 * and numeric answers. It reports the answer as the plain string the judge expects.
 */
export function choicesFor(item: Item, rnd: () => number = Math.random): string[] {
  if (item.type === "mcq") return shuffle(item.options, rnd);
  if (item.type === "gap") return shuffle(item.options, rnd);
  if (item.type === "tf") return ["true", "false"];
  return [];
}

export const choiceLabel = (item: Item, c: string) => (item.type === "tf" ? (c === "true" ? "True" : "False") : c);

export function Prompt({ item, className = "" }: { item: Item; className?: string }) {
  if (item.type === "gap") {
    const [a, b] = item.text.split("___");
    return (
      <p className={`text-balance font-display text-xl leading-snug text-ink sm:text-2xl ${className}`}>
        {a}
        <span className="mx-1 inline-block min-w-16 border-b-2 border-dashed border-brand align-baseline">&nbsp;</span>
        {b}
      </p>
    );
  }
  return <p className={`text-balance font-display text-xl leading-snug text-ink sm:text-2xl ${className}`}>{promptText(item)}</p>;
}

/** Answer buttons with 1–4 (or T/F) keyboard shortcuts. Locks after a pick until the item changes. */
export function Choices({
  item,
  rnd,
  onPick,
  disabled,
  reveal,
}: {
  item: Item;
  rnd?: () => number;
  onPick: (answer: string, el: HTMLElement) => void;
  disabled?: boolean;
  /** After a pick: which choice was right and which was picked, to colour them. */
  reveal?: { right: string; picked: string } | null;
}) {
  const [choices] = useState(() => choicesFor(item, rnd));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (disabled || reveal || e.metaKey || e.ctrlKey || (e.target as HTMLElement)?.tagName === "INPUT") return;
      let i = Number(e.key) - 1;
      if (item.type === "tf") i = e.key.toLowerCase() === "t" ? 0 : e.key.toLowerCase() === "f" ? 1 : i;
      const b = refs.current[i];
      if (b && choices[i] != null) {
        e.preventDefault();
        onPick(choices[i], b);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choices, disabled, reveal, onPick, item.type]);

  if (item.type === "numeric") return <NumericAnswer item={item} onPick={onPick} disabled={disabled || Boolean(reveal)} />;

  return (
    <div className={`grid gap-2.5 ${item.type === "tf" ? "grid-cols-2" : "sm:grid-cols-2"}`}>
      {choices.map((c, i) => {
        const state = !reveal ? "" : c === reveal.right || choiceLabel(item, c) === reveal.right ? "right" : c === reveal.picked ? "wrong" : "dim";
        return (
          <button
            key={c}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            disabled={disabled || Boolean(reveal)}
            onClick={(e) => onPick(c, e.currentTarget)}
            data-state={state}
            className="arena-choice group flex min-h-14 items-center gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left font-semibold text-ink"
          >
            <kbd className="grid size-7 shrink-0 place-items-center rounded-lg bg-bg font-display text-sm text-muted group-data-[state=right]:bg-mint group-data-[state=right]:text-ink">
              {item.type === "tf" ? (i === 0 ? "T" : "F") : i + 1}
            </kbd>
            <span className="min-w-0 text-pretty">{choiceLabel(item, c)}</span>
          </button>
        );
      })}
    </div>
  );
}

function NumericAnswer({ item, onPick, disabled }: { item: Extract<Item, { type: "numeric" }>; onPick: (a: string, el: HTMLElement) => void; disabled?: boolean }) {
  const [v, setV] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), [item.id]);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim() && ref.current) onPick(v, ref.current);
      }}
    >
      <label className="sr-only" htmlFor={`num-${item.id}`}>
        Your answer
      </label>
      <input
        ref={ref}
        id={`num-${item.id}`}
        name="answer"
        inputMode="decimal"
        autoComplete="off"
        value={v}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        placeholder={item.unit ? `Answer in ${item.unit}` : "Your answer"}
        className="min-h-14 min-w-0 flex-1 rounded-2xl border-2 border-line bg-surface px-4 font-display text-xl tabular-nums text-ink outline-none focus:border-brand"
      />
      <button type="submit" disabled={disabled || !v.trim()} className="arena-btn rounded-2xl bg-brand px-5 font-display text-lg text-white">
        Check
      </button>
    </form>
  );
}
