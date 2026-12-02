import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { BoardModel } from "../../hooks/useBoard";
import { pagePixels } from "../../hooks/useFitScreen";
import { useT } from "../../i18n/react";
import { blockOf } from "../../lib/skillBlocks";

type Menu = NonNullable<ReturnType<BoardModel["cardMenu"]>>;

const plain = (s: string) => s.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();

// The abilities of a clicked card, in a menu beside it: one row per ability with its kind, cost and what it does, and Use
// (Skip for a waiting ability that may be declined). It opens toward the battle bar so it doesn't cover the circles next to the card;
// a card in a pile (drop zone, G zone) anchors it to that pile's slot. A click outside closes it
export function CardMenu({ menu, board }: { menu: Menu; board: RefObject<HTMLElement | null> }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; up: boolean }>();
  useLayoutEffect(() => {
    const main = board.current, el = box.current;
    if (!main || !el) return;
    const anchor = main.querySelector(`.slot [data-uid="${menu.uid}"], .hand [data-uid="${menu.uid}"]`)?.closest(".slot, .hand-slot")
      ?? main.querySelector(`[data-uid="${menu.uid}"]`)?.closest(".zone-slot, .slot");
    const page = pagePixels();
    const m = page.rect(main.getBoundingClientRect());
    const a = anchor ? page.rect(anchor.getBoundingClientRect()) : { left: m.left + m.width / 2, right: m.left + m.width / 2, top: m.top + m.height / 2, bottom: m.top + m.height / 2 };
    const mid = main.querySelector(".mid");
    const barTop = mid ? page.rect(mid.getBoundingClientRect()).top : m.top + m.height / 2;
    const up = a.top > barTop;   // our half: open upward, toward the bar; the opponent's: downward
    const w = el.offsetWidth;
    const left = Math.min(Math.max((a.left + a.right) / 2 - m.left - w / 2, 8), m.width - w - 8);
    setAt({ left, top: up ? a.top - m.top - 8 : a.bottom - m.top + 8, up });
  }, [menu.uid]);
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as Element).closest?.(`[data-uid="${menu.uid}"]`)) menu.close(); };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [menu]);
  return (
    <div ref={box} className={`card-menu ${at?.up ? "up" : ""}`} role="menu"
      style={at ? { left: at.left, top: at.top } : { visibility: "hidden" }}>
      <div className="card-menu-head">
        <span className="nm">{menu.card.name}</span>
        <span className="n">{t("menu.abilities", { n: menu.rows.length })}</span>
      </div>
      {menu.rows.map((r) => {
        const b = blockOf(menu.card.text, menu.card.abilities, r.ability);
        return (
          <div key={r.key} className={`card-menu-row ${r.waiting ? "waiting" : ""}`}>
            <div className="what">
              <div className="head">
                <span className="kind">{r.ability.kind}</span>
                {[b.cost && plain(b.cost), b.cond && plain(b.cond)].filter(Boolean).map((x, i) => <span key={i} className="meta">{x}</span>)}
                {r.waiting && <span className="wait">{t("menu.waiting")}</span>}
              </div>
              <p>{r.about ? `${r.about}: ` : ""}{plain(b.effect)}</p>
            </div>
            {r.skip && <button className="btn" onClick={r.skip}>{t("btn.none")}</button>}
            <button className="btn primary" onClick={r.use}>{t("menu.use")}</button>
          </div>
        );
      })}
    </div>
  );
}
