import type { ReactNode } from "react";
import { cardByKey as db } from "../../data/cards";
import { criticalOf, powerOf } from "../../engine/rules";
import type { Circle, PlayerId, PlayerState } from "../../engine/types";
import { useT } from "../../i18n/react";
import { LAYOUT, type Light, type Zone } from "../../lib/board";
import { CardView } from "../CardView";

interface Props {
  p: PlayerId;
  ps: PlayerState;
  piles: Record<"playedG" | "gZone" | "damage" | "deck" | "drop" | "bind", ReactNode>;
  selUid?: string;
  pickedCircle?: Circle;                  // circle already chosen to receive the trigger's Power+5000
  lightOf: (uid: string) => Light;        // yellow/orange border for cards with a pending/resolving ability, green for cards to pick
  soulLight: Light;
  atkCircles: Circle[];                   // attacker/booster selected or attacking (red border)
  aimedCircles: Circle[];                 // unit being attacked (red dashed border)
  guardCircles: Circle[];                 // rear-guards chosen to intercept (blue border)
  canCircles: Circle[];                   // rear-guards that can intercept now (green dashed)
  latestCircles: Circle[];                // the opponent's latest move (white border)
  tags: Partial<Record<Circle, { text: string; kind: string; uid: string; brief?: boolean }>>;   // a word above the circle saying what the unit is doing
  bonus: Partial<Record<Circle, number>>; // Power from the selected boost (shown in advance)
  isTarget: (c: Circle) => boolean;
  onCircle: (c: Circle) => void;
  onPile: (z: Zone, circle?: Circle) => void;   // circle: a rear-guard's soul
  onCard: (uid: string) => void;          // click a soul card that sticks out (choose that card's ability)
}

// One player's half of the board: seven columns of card-sized slots in two rows, each slot with a label row above it.
// Ours: played G over damage (two slots wide each) | the field | deck and G zone over drop and bind; the opponent's is the same turned half around
// (CSS grid areas per side), so their back row is on top and their piles mirror ours
export function FieldSide({ p, ps, piles, selUid, pickedCircle, lightOf, soulLight, atkCircles, aimedCircles, guardCircles, canCircles, latestCircles, tags, bonus, isTarget, onCircle, onPile, onCard }: Props) {
  // Soul cards with a pending ability (e.g. the starter after being ridden upon) stick out from under VC so they can be seen and clicked
  const soulCard = ps.soul.find((c) => lightOf(c.uid));
  const t = useT();
  return (
    <section className={`half ${p}`}>
      {piles.playedG}{piles.gZone}{piles.damage}{piles.deck}{piles.drop}{piles.bind}
      {LAYOUT[p].map((c) => {
        const unit = ps.circles[c];
        const soul = c === "vc" ? ps.soul.length : unit?.soul?.length ?? 0;
        return (
          <div key={c} className="cell" style={{ gridArea: c }}>
            <div className="cell-label tags">
              {tags[c] && <span key={tags[c]!.uid + tags[c]!.text} className={`tag-word ${tags[c]!.kind} ${tags[c]!.brief ? "brief" : ""}`}>{tags[c]!.text}</span>}
              {(c === "vc" || soul > 0) && (
                <button className={`pill soul-count ${c === "vc" ? soulLight ?? "" : ""}`} onClick={() => onPile(c === "vc" ? "soul" : "rcSoul", c === "vc" ? undefined : c)}>{t("badge.soul")} {soul}</button>
              )}
            </div>
            <div className={`slot ${c === "vc" ? "vc" : ""} ${isTarget(c) ? "target" : ""} ${(unit && lightOf(unit.uid)) ?? ""} ${atkCircles.includes(c) ? "atk" : ""} ${aimedCircles.includes(c) ? "aimed" : ""} ${guardCircles.includes(c) ? "guard" : canCircles.includes(c) ? "can" : ""} ${latestCircles.includes(c) ? "latest" : ""}`} onClick={() => onCircle(c)}>
              <span className="lbl">{c === "vc" ? "VC" : "RC"}</span>
              {c === "vc" && ps.heart && (lightOf(ps.heart.uid)
                // A heart with a pending ability (e.g. Nightrose "when a G unit strides") sticks out to be clicked separately from the G unit
                ? <span className="heart soul-peek lit" onClick={(e) => { e.stopPropagation(); onCard(ps.heart!.uid); }}><CardView inst={ps.heart} noRotate light={lightOf(ps.heart.uid)} /></span>
                : <span className="heart"><CardView inst={ps.heart} noRotate /></span>)}
              {c === "vc" && soulCard && (
                <span className="soul-peek" onClick={(e) => { e.stopPropagation(); onCard(soulCard.uid); }}>
                  <CardView inst={soulCard} noRotate light={lightOf(soulCard.uid)} />
                </span>
              )}
              {c !== "vc" && !!unit?.soul?.length && <span className="rc-soul"><CardView inst={unit.soul[unit.soul.length - 1]} noRotate plain /></span>}
              {unit && (() => {
                const power = powerOf(db, ps, c) + (bonus[c] ?? 0);
                const base = powerOf(db, ps, c) - unit.mods.reduce((n, m) => n + (m.stat === "power" ? m.value : 0), 0);
                const view = <CardView inst={unit} power={power} noName mark powerUp={power > base} critUp={criticalOf(db, unit) - (db[unit.key].critical ?? 0)}
                  selected={unit.uid === selUid} picked={pickedCircle === c} noRotate={c === "vc" && !!ps.mate && !ps.heart} />;
                // Legion: the mate sits on the left of the vanguard as one picture; the pair rests together.
                // Strided, the mate waits under the G unit like the heart
                if (c !== "vc" || !ps.mate) return view;
                if (ps.heart) return <><span className="heart mate-under"><CardView inst={ps.mate} noRotate /></span>{view}</>;
                return <span className={`legion ${unit.rested ? "rested" : ""}`}><CardView inst={ps.mate} noName noRotate />{view}</span>;
              })()}
              {ps.locked?.[c] && <><CardView inst={ps.locked[c]!} /><span className="tag">{t("card.locked")}</span></>}
              {unit?.hollowed && <span className="tag">{t("card.hollow")}</span>}
              {/* The soul, stacked unseen under VC: cards going into or out of the soul fly to and from VC */}
              {c === "vc" && <span className="soul-stack">{ps.soul.filter((s) => s.uid !== soulCard?.uid).map((s) => <CardView key={s.uid} inst={s} noRotate plain />)}</span>}
            </div>
          </div>
        );
      })}
    </section>
  );
}
