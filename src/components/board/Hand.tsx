import { useLayoutEffect, useRef } from "react";
import type { CardInstance, PlayerId } from "../../engine/types";
import type { Light } from "../../lib/board";
import { cardByKey as db } from "../../data/cards";
import { isSentinel, shieldOf } from "../../engine/rules";
import { useT } from "../../i18n/react";
import { fmt } from "../../lib/format";
import { CardView } from "../CardView";
import { DEAL_GAP_MS, MOVE_EASE, MOVE_MS, type Spot } from "../../hooks/useCardFlight";
import { pagePixels, type Box } from "../../hooks/useFitScreen";

// The hand in one row along the screen edge; when space runs out the cards overlap, the last one fully visible
export function Hand({ p, hidden, cards, seen, selUid, lightOf, picks, guards, guardStep, onClick, onHover }: {
  p: PlayerId;
  hidden?: boolean;                                // the bot's hand: show card backs
  cards: CardInstance[];
  seen: Map<string, Spot>;                         // previous positions on the board: cards entering the hand fly from where they were (from the deck if unknown)
  selUid?: string;
  lightOf: (uid: string) => Light;
  picks: string[];
  guards: string[];
  guardStep?: boolean;                             // our guard step: every card can be picked (green) and shows its shield
  onClick: (inst: CardInstance) => void;
  onHover: (uid: string | undefined) => void;     // on hover the detail panel temporarily shows that card
}) {
  const slots = useRef(new Map<string, HTMLElement>());
  const lastRects = useRef(new Map<string, Box>());

  // FLIP: compare positions before/after render; existing cards slide from their old place, new cards fly from where they were on the board
  useLayoutEffect(() => {
    const page = pagePixels();
    const deckEl = document.querySelector(`.half.${p} .deck .zone-slot`);
    const deck = deckEl && page.rect(deckEl.getBoundingClientRect());
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rects = new Map<string, Box>();
    let dealt = 0;
    for (const [uid, el] of slots.current) {
      const now = page.rect(el.getBoundingClientRect());
      rects.set(uid, now);
      const spot = seen.get(uid);
      const from = lastRects.current.get(uid) ?? (spot ? { left: spot.x - now.width / 2, top: spot.y - now.height / 2 } : deck);
      if (still || !from || typeof el.animate !== "function") continue;
      const dx = from.left - now.left, dy = from.top - now.top;
      if (!dx && !dy) continue;
      const isNew = !lastRects.current.has(uid);
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
        { duration: MOVE_MS, delay: isNew ? dealt++ * DEAL_GAP_MS : 0, easing: MOVE_EASE, fill: "backwards" });
    }
    lastRects.current = rects;
  }, [cards, p]);

  const t = useT();
  const slotRef = (uid: string) => (el: HTMLElement | null) => { if (el) slots.current.set(uid, el); else slots.current.delete(uid); };
  return (
    <div className={`hand ${p}`}>
      <div className="hand-row">
      {cards.map((h) => (
        <span key={h.uid} ref={slotRef(h.uid)} className="hand-slot" onMouseEnter={hidden ? undefined : () => onHover(h.uid)} onMouseLeave={hidden ? undefined : () => onHover(undefined)}>
          <CardView inst={h} plain hidden={hidden} selected={h.uid === selUid} light={hidden ? undefined : lightOf(h.uid) ?? (guardStep && !guards.includes(h.uid) ? "can" : undefined)}
            picked={!hidden && picks.includes(h.uid)} guarding={!hidden && guards.includes(h.uid)}
            shield={guardStep && !hidden ? (isSentinel(db[h.key]) ? t("card.noHit") : fmt(shieldOf(db, h))) : undefined} onClick={() => onClick(h)} />
        </span>
      ))}
      </div>
    </div>
  );
}
