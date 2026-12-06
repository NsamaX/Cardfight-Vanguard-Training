import { useEffect, useRef, type RefObject } from "react";
import type { LogEntry } from "../lib/board";
import { fmt } from "../lib/format";
import { pagePixels } from "./useFitScreen";

// A trigger's bonus (Power+, Critical+1) floats up from the unit that got it, for each new trigger entry in the log
// Only a log that grew counts: undo, a new game or opening a replay shows nothing
export function useTriggerPops(root: RefObject<HTMLElement | null>, log: LogEntry[]) {
  const seen = useRef(log.length);
  useEffect(() => {
    const from = seen.current;
    seen.current = log.length;
    const main = root.current;
    if (!main || log.length <= from) return;
    // One pop per unit: a critical trigger giving both bonuses to the vanguard shows them on two lines
    const lines = new Map<string, string[]>();
    for (const e of log.slice(from)) {
      if (e.code !== "trigger" || !e.cardUid) continue;
      const text = e.text.key === "log.triggerPower" ? `+${fmt(Number(e.text.params?.v))}` : e.text.key === "log.triggerCritical" ? "★+1" : undefined;
      if (text) lines.set(e.cardUid, [...(lines.get(e.cardUid) ?? []), text]);
    }
    const page = pagePixels();
    for (const [uid, texts] of lines) {
      const el = main.querySelector<HTMLElement>(`.slot [data-uid="${uid}"]`);
      if (!el) continue;
      const r = page.rect(el.getBoundingClientRect());
      const pop = document.createElement("span");
      pop.className = `trigger-pop${texts.includes("★+1") ? " crit" : ""}`;
      pop.textContent = texts.join("\n");
      Object.assign(pop.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
      pop.addEventListener("animationend", () => pop.remove());
      main.appendChild(pop);
    }
  }, [root, log]);
}
