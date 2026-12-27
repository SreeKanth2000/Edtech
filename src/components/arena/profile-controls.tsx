"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Avatar } from "@/lib/arena/progress";
import { blockInvites, buyItem, saveAvatar } from "@/app/arena/actions";
import { AvatarArt } from "./avatar";
import { Glyph } from "./icons";

type ItemDef = { slot: keyof Avatar; id: string; name: string; level?: number; coins?: number };
const SLOT_LABEL: Record<keyof Avatar, string> = { body: "Colour", face: "Face", hat: "Hat", trail: "Trail" };

export function AvatarEditor({ avatar, level, coins, owned, items }: { avatar: Avatar; level: number; coins: number; owned: string[]; items: ItemDef[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState(avatar);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const has = new Set(owned);
  const usable = (i: ItemDef) => (i.coins ? has.has(`${i.slot}:${i.id}`) : !i.level || level >= i.level);
  const changed = JSON.stringify(draft) !== JSON.stringify(avatar);

  return (
    <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
      <div className="grid place-items-center">
        <span key={JSON.stringify(draft)} className="arena-pop grid size-32 place-items-center rounded-full bg-bg">
          <AvatarArt avatar={draft} size={110} />
        </span>
      </div>
      <div className="space-y-3">
        {(Object.keys(SLOT_LABEL) as (keyof Avatar)[]).map((slot) => (
          <fieldset key={slot}>
            <legend className="mb-1 text-xs font-semibold text-muted">{SLOT_LABEL[slot]}</legend>
            <div className="flex flex-wrap gap-1.5">
              {items
                .filter((i) => i.slot === slot)
                .map((i) => {
                  const ok = usable(i);
                  const on = draft[slot] === i.id;
                  return (
                    <button
                      key={i.id}
                      type="button"
                      aria-pressed={on}
                      disabled={pending}
                      onClick={() => {
                        setMsg(null);
                        if (ok) return setDraft({ ...draft, [slot]: i.id });
                        if (i.coins)
                          start(async () => {
                            if (coins < i.coins!) return setMsg(`${i.name} costs ${i.coins} coins. You have ${coins}.`);
                            const r = await buyItem(slot, i.id);
                            if (!r.ok) return setMsg(r.error);
                            setDraft({ ...draft, [slot]: i.id });
                            router.refresh();
                          });
                        else setMsg(`${i.name} unlocks at level ${i.level}.`);
                      }}
                      className="arena-chip flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
                    >
                      {!ok && <Glyph name={i.coins ? "coin" : "lock"} size={14} />}
                      {i.name}
                      {!ok && <span className="text-xs text-muted">{i.coins ? `${i.coins}` : `Lv ${i.level}`}</span>}
                    </button>
                  );
                })}
            </div>
          </fieldset>
        ))}
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={!changed || pending}
            onClick={() =>
              start(async () => {
                const r = await saveAvatar(draft);
                setMsg(r.ok ? "Saved." : r.error);
                if (r.ok) router.refresh();
              })
            }
            className="arena-btn rounded-full bg-brand px-5 py-2 font-display text-white disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save avatar"}
          </button>
          <p className="text-sm text-muted" aria-live="polite">
            {msg}
          </p>
        </div>
      </div>
    </div>
  );
}

export function InviteToggle({ blocked }: { blocked: boolean }) {
  const [on, setOn] = useState(blocked);
  const [pending, start] = useTransition();
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        name="block-invites"
        checked={on}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          start(async () => {
            const r = await blockInvites(next);
            if (!r.ok) setOn(!next);
          });
        }}
        className="mt-1 size-5 accent-brand"
      />
      <span>
        <span className="block font-semibold text-ink">Block game invites</span>
        <span className="block text-sm text-muted">When on, invite links you receive won&apos;t open a game with you. You can still invite friends yourself.</span>
      </span>
    </label>
  );
}
