import { useLayoutEffect, useState, type RefObject } from "react";
import type { MsgKey } from "../../i18n/msg";
import { useT } from "../../i18n/react";

// The first time a mark appears on the board, a one-line tip explains its color (one tip at a time, the most important first);
// "Got it" dismisses it for good in this browser. The Colors item in the rail shows them all at any time.
// touch: only on touch screens, where pressing and holding a card shows its details (no color, so no swatch)
const TIPS: { kind: string; on: string; text: MsgKey; touch?: boolean }[] = [
  { kind: "peek", on: ".hand.me .card", text: "hint.peek", touch: true },
  { kind: "active", on: ".slot.active, .card.active, .zone-slot.active", text: "hint.active" },
  { kind: "source", on: ".slot.source, .card.source, .zone-slot.source, .pill.source", text: "hint.source" },
  { kind: "guard", on: ".card .shield-tag, .card.guard, .slot.guard", text: "hint.guard" },
  { kind: "can", on: ".slot.target, .slot.can, .card.can, .zone-slot.can", text: "hint.can" },
  { kind: "atk", on: ".slot.atk", text: "hint.atk" },
  { kind: "latest", on: ".slot.latest", text: "hint.latest" },
];
const STORE = "seen-tips";
const readSeen = (): string[] => { try { return JSON.parse(localStorage.getItem(STORE) ?? "[]"); } catch { return []; } };

// root: the board, looked at again after every render
export function useTip(root: RefObject<HTMLElement | null>, touch: boolean) {
  const [seen, setSeen] = useState(readSeen);
  const [tip, setTip] = useState<(typeof TIPS)[number]>();
  useLayoutEffect(() => {
    const main = root.current;
    if (!main) return;
    setTip(TIPS.find((x) => (!x.touch || touch) && !seen.includes(x.kind) && main.querySelector(x.on)));
  });
  const dismiss = () => {
    if (!tip) return;
    const next = [...seen, tip.kind];
    setSeen(next);
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* private window: shown again next time */ }
  };
  return tip && { ...tip, dismiss };
}

export function TipRow({ tip }: { tip: NonNullable<ReturnType<typeof useTip>> }) {
  const t = useT();
  return (
    <div className="tip-row" role="status">
      {!tip.touch && <i className={`swatch ${tip.kind}`} />}
      <span>{t(tip.text)}</span>
      <button className="btn" onClick={tip.dismiss}>{t("hint.gotIt")}</button>
    </div>
  );
}

// What each color on the board means, opened from the rail's Colors item
const LEGEND: { kind: string; name: MsgKey; text: MsgKey }[] = [
  { kind: "can", name: "legend.can", text: "legend.canText" },
  { kind: "chosen", name: "legend.chosen", text: "legend.chosenText" },
  { kind: "source", name: "legend.source", text: "legend.sourceText" },
  { kind: "active", name: "legend.active", text: "legend.activeText" },
  { kind: "atk", name: "legend.atk", text: "legend.atkText" },
  { kind: "aimed", name: "legend.aimed", text: "legend.aimedText" },
  { kind: "guard", name: "legend.guard", text: "legend.guardText" },
  { kind: "latest", name: "legend.latest", text: "legend.latestText" },
  { kind: "turn", name: "legend.turn", text: "legend.turnText" },
];

export function ColorsDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <div className="veil" onClick={onClose}>
      <div className="dialog legend" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head"><span>{t("legend.title")}</span><button className="btn" onClick={onClose}>×</button></div>
        {LEGEND.map((l) => (
          <div key={l.kind} className="legend-row">
            <i className={`swatch big ${l.kind}`} />
            <div><b>{t(l.name)}</b><span className="mute">{t(l.text)}</span></div>
          </div>
        ))}
      </div>
    </div>
  );
}
