import { useEffect, useRef, type RefObject } from "react";
import { cardByKey as db } from "../data/cards";
import type { GameState } from "../engine/types";
import { useT } from "../i18n/react";
import { breakOf, type LogEntry } from "../lib/board";
import { fmt } from "../lib/format";
import { pagePixels } from "./useFitScreen";

// Effects on the board for new log entries (only a log that grew counts: undo, a new game or opening a replay shows nothing;
// from: entries before it play nothing, e.g. replay steps jumped over):
// - a trigger's bonus (Power+, Critical+1) floats up from the unit that got it, as soon as it is given
// - a battle's result over the attacked unit: HIT (the unit shakes) or GUARD; shownTo holds it back while cards are on show
// - a Limit Break / Generation Break ability starting: a banner sweeps across the board (one after another)
export const BANNER_MS = 1000;   // a break banner's time on screen (the break-banner animation in globals.css); the ability's panel waits for it

export function useBattlePops(root: RefObject<HTMLElement | null>, log: LogEntry[], shownTo: number, s: GameState, from = 0) {
  const t = useT();
  const seenTrig = useRef(log.length);
  const seenResult = useRef(shownTo);
  useEffect(() => {
    const main = root.current;
    const fromTrig = Math.max(seenTrig.current, from), fromResult = Math.max(Math.min(seenResult.current, shownTo), from);
    seenTrig.current = log.length;
    seenResult.current = shownTo;
    if (!main) return;
    const page = pagePixels();
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const unit = (uid: string) => main.querySelector<HTMLElement>(`.slot [data-uid="${uid}"]`);
    const pop = (el: HTMLElement, cls: string, text: string) => {
      const r = page.rect(el.getBoundingClientRect());
      const p = document.createElement("span");
      p.className = cls;
      p.textContent = text;
      Object.assign(p.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
      p.addEventListener("animationend", () => p.remove());
      main.appendChild(p);
    };

    // One pop per unit: a critical trigger giving both bonuses to the vanguard shows them on two lines
    const lines = new Map<string, string[]>();
    for (const e of log.length > fromTrig ? log.slice(fromTrig) : []) {
      if (e.code !== "trigger" || !e.cardUid) continue;
      const text = e.text.key === "log.triggerPower" ? `+${fmt(Number(e.text.params?.v))}` : e.text.key === "log.triggerCritical" ? "★+1" : undefined;
      if (text) lines.set(e.cardUid, [...(lines.get(e.cardUid) ?? []), text]);
    }
    for (const [uid, texts] of lines) {
      const el = unit(uid);
      if (el) pop(el, `trigger-pop${texts.includes("★+1") ? " crit" : ""}`, texts.join("\n"));
    }

    const breaks = (log.length > fromTrig ? log.slice(fromTrig) : []).flatMap((e) => breakOf(db, s, e) ?? []);
    breaks.forEach((b, i) => {
      const banner = document.createElement("div");
      banner.className = `break-banner ${b.kind === "LB" ? "lb" : "gb"}`;
      banner.style.animationDelay = `${i * BANNER_MS}ms`;
      banner.append(Object.assign(document.createElement("b"), { textContent: t(b.kind === "LB" ? "fx.limitBreak" : "fx.generationBreak") }));
      banner.addEventListener("animationend", () => banner.remove());
      main.appendChild(banner);
    });

    for (const e of shownTo > fromResult ? log.slice(fromResult, shownTo) : []) {
      if ((e.code !== "hit" && e.code !== "no-hit") || !e.cardUid) continue;
      const el = unit(e.cardUid);
      if (!el) continue;
      const hit = e.code === "hit";
      pop(el, `battle-pop ${hit ? "hit" : "guard"}`, t(hit ? "fx.hit" : "fx.guard"));
      const slot = el.closest<HTMLElement>(".slot");
      if (hit && slot && !still && typeof slot.animate === "function") {
        slot.animate([0, -7, 6, -4, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 360, easing: "ease-out" });
      }
    }
  }, [root, log, shownTo, from, t]);   // s: read with the log that changed it
}
