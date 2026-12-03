import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GameState } from "../../engine/types";
import type { MsgKey } from "../../i18n/msg";
import { useT } from "../../i18n/react";
import { PHASES, phaseIndex } from "../../lib/board";
import { ICONS } from "./Icons";

export interface MenuItem { icon: keyof typeof ICONS; label: string; onClick: () => void; alert?: boolean; disabled?: boolean }

const SHORT: Partial<Record<MsgKey, MsgKey>> = {
  "phase.setup": "phaseShort.setup", "phase.stand": "phaseShort.stand", "phase.draw": "phaseShort.draw", "phase.ride": "phaseShort.ride",
  "phase.stride": "phaseShort.stride", "phase.main": "phaseShort.main", "phase.battle": "phaseShort.battle", "phase.end": "phaseShort.end",
};

// Left edge of the screen: the turn's phases top to bottom (the current one a chip, blue on our turn, red on the opponent's),
// Undo / Redo right under the phases, the game's menu at the bottom. Folded it shows short names and icons; the toggle at the top unfolds it over the board with full names. START shows only while the game is being set up.
// turn: whose turn it is, seen from this screen (bottom = "me"); unset before the game starts
// extra: shown above the items while unfolded (phones: a replay's controls)
export function Rail({ s, turn, history = [], items, extra }: { s: GameState; turn?: "me" | "bot"; history?: MenuItem[]; items: MenuItem[]; extra?: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);
  const current = turn ? phaseIndex(s) : -1;
  // A click outside the unfolded rail folds it
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);
  const toggle = t(open ? "ui.railFold" : "ui.railUnfold");
  const button = (it: MenuItem, i: number) => (
    <button key={it.icon + i} role="menuitem" className={`rail-btn ${it.alert ? "alert" : ""}`} title={it.label} aria-label={it.label} disabled={it.disabled}
      onClick={() => { if (it.icon !== "undo" && it.icon !== "redo") setOpen(false); it.onClick(); }}>
      {ICONS[it.icon]}<span className="name">{it.label}</span>
    </button>
  );
  return (
    <nav ref={box} className={`rail ${open ? "open" : ""}`}>
      <button className="rail-btn rail-toggle" onClick={() => setOpen(!open)} title={toggle} aria-label={toggle} aria-expanded={open}><span className="ico-wide">{ICONS.sidebar}</span><span className="ico-phone">{ICONS.menu}</span></button>
      <ol className="phases">
        {PHASES.map((ph, i) => (i > 0 || i === current) && (
          <li key={ph.label} className={`ph ${i === current ? `on ${turn}` : i < current ? "past" : ""}`} title={t(ph.label)}>
            <span className="short">{t(SHORT[ph.label]!)}</span>
            <span className="name">{t(ph.label)}</span>
          </li>
        ))}
      </ol>
      {history.length > 0 && <div className="rail-history">{history.map(button)}</div>}
      <div className="rail-items" role="menu">{open && extra}{items.map(button)}</div>
    </nav>
  );
}

// Phones: the phases as a row of dots at the top of the screen, the current one a chip with its name (blue on our turn, red on the opponent's)
export function PhaseDots({ s, turn }: { s: GameState; turn?: "me" | "bot" }) {
  const t = useT();
  const current = turn ? phaseIndex(s) : -1;
  return (
    <div className="phase-dots">
      {PHASES.map((ph, i) => (i > 0 || i === current) && (i === current
        ? <span key={ph.label} className={`on ${turn}`}>{t(ph.label)}</span>
        : <i key={ph.label} className={i < current ? "past" : ""} title={t(ph.label)} />))}
    </div>
  );
}
