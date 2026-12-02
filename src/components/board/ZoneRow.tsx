import type { ReactNode } from "react";
import type { PlayerState } from "../../engine/types";
import type { MsgKey } from "../../i18n/msg";
import { useT } from "../../i18n/react";
import type { Light } from "../../lib/board";
import { CardView } from "../CardView";

// A pile on the board: a card-sized slot with a label row above it (the zone's name on the left, extra marks and the count on the right).
// zone: the grid area (FieldSide places it) and a class for the card flights; click anywhere on it to see the whole zone
function PileCell({ zone, name, count, marks, light, slotClass = "", slotStyle, onOpen, children }: {
  zone: string; name: MsgKey; count: number; marks?: ReactNode; light: Light; slotClass?: string; slotStyle?: React.CSSProperties; onOpen: () => void; children: ReactNode;
}) {
  const t = useT();
  return (
    <div className={`cell pile-group ${zone}`} style={{ gridArea: zone }} onClick={onOpen}>
      <div className="cell-label"><span>{t(name)}</span>{marks}<span className="n">{count}</span></div>
      <div className={`zone-slot ${slotClass} ${light ?? ""}`} style={slotStyle}>{children}</div>
    </div>
  );
}

const PILE_BADGE = { bind: "badge.bind", deck: "badge.deck", drop: "badge.drop" } as const;

// Bind / deck / drop: the top card (the deck shows card backs). Every card is stacked in the slot (the last one on top),
// so cards entering/leaving any pile fly from and to it. shuffling: the deck was just shuffled (the top cards split and come back together)
export function PileSlot({ ps, zone, light, shuffling, onOpen }: { ps: PlayerState; zone: keyof typeof PILE_BADGE; light: Light; shuffling?: boolean; onOpen: () => void }) {
  const list = ps[zone];
  return (
    <PileCell zone={zone} name={PILE_BADGE[zone]} count={list.length} light={light} slotClass={shuffling ? "shuffling" : ""} onOpen={onOpen}>
      {zone === "deck"
        ? list.slice().reverse().map((c) => <span key={c.uid} className="back" data-uid={c.uid} />)
        : list.map((c) => <CardView key={c.uid} inst={c} noRotate plain />)}
    </PileCell>
  );
}

// G zone: the face-down G units (backs); the face-up ones sit in their own slot (PlayedG)
// tag: a word in the label saying what can be done with it now (G GUARDIAN while one can be called)
export function GZoneSlot({ ps, light, tag, onOpen }: { ps: PlayerState; light: Light; tag?: string; onOpen: () => void }) {
  const down = ps.gZone.filter((c) => !c.faceUp);
  return (
    <PileCell zone="gZone" name="badge.gZone" count={down.length} marks={tag && <span className="tag-word can">{tag}</span>} light={light} onOpen={onOpen}>
      {down.map((c) => <span key={c.uid} className="back g" data-uid={c.uid} />)}
    </PileCell>
  );
}

// Face-up G units in the order used, lying sideways in a row like damage (two slots wide), the newest nearest the field and
// fully visible. gb: Generation Break when an effect makes it differ from the number of face-up G units
export function PlayedG({ ps, gb, onInspect }: { ps: PlayerState; gb: number; onInspect: (uid: string) => void }) {
  const t = useT();
  const up = ps.gZone.filter((c) => c.faceUp);
  return (
    <div className="cell played-g" style={{ gridArea: "playedG" }}>
      <div className="cell-label"><span>{t("badge.playedG")}</span>{gb !== up.length && <span className="gb">{t("badge.gb", { n: gb })}</span>}<span className="n">{up.length}</span></div>
      <div className="zone-slot sideways" style={{ "--n": up.length } as React.CSSProperties}>
        {up.map((c, i) => <span key={c.uid} className="side-card" style={{ "--i": i } as React.CSSProperties}><CardView inst={c} noRotate plain noGrade onClick={() => onInspect(c.uid)} /></span>)}
      </div>
    </div>
  );
}

// Damage: the cards lying sideways in a row (two slots wide), the newest nearest the field; the label shows one pip per damage (filled = face up,
// can pay Counter Blast; outlined = face down) up to six
export function DamageSlot({ ps, light, onOpen }: { ps: PlayerState; light: Light; onOpen: () => void }) {
  const t = useT();
  const pips = (
    <span className="pips" aria-label={t("badge.cbReady", { n: ps.damage.filter((d) => d.faceUp).length })}>
      {Array.from({ length: 6 }, (_, i) => <i key={i} className={`pip ${ps.damage[i] ? (ps.damage[i].faceUp ? "up" : "down") : ""}`} />)}
    </span>
  );
  return (
    <PileCell zone="damage" name="badge.damage" count={ps.damage.length} marks={pips} light={light} slotClass="sideways damage" slotStyle={{ "--n": ps.damage.length } as React.CSSProperties} onOpen={onOpen}>
      {ps.damage.map((d, i) => <span key={d.uid} className="side-card" style={{ "--i": i } as React.CSSProperties}><CardView inst={d} noRotate plain /></span>)}
    </PileCell>
  );
}
