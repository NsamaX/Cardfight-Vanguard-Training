import type { BoardModel } from "../../hooks/useBoard";
import { useT } from "../../i18n/react";
import { cardByKey as db } from "../../data/cards";
import { locate } from "../../engine/state";
import { other } from "../../engine/rules";
import type { CardInstance, Deck, PlayerId } from "../../engine/types";
import { findCard, type Light } from "../../lib/board";
import { byGradeThenName } from "../../lib/deckEdit";
import { Modal, ModalCard } from "../Modal";

const PUBLIC: string[] = ["drop", "bind", "soul", "damage"];
const STEPS_SHOWN = 3;
const ZONE_TAGS: string[] = ["hand", "deck", "drop", "soul", "damage", "bind"];

// Cards to choose for the resolving ability, in a panel over one half of the board (side: the opponent's, so our field and hand
// stay in view): the ability's card and kind, what it has done so far (its log lines since it started), the question, and the cards.
// When the choices come from a public zone (drop, bind, soul, damage) or our hand, the whole zone is shown and the cards that
// can't be chosen are dimmed. Pick and confirm with the dock's buttons; Hide folds the panel to look at the board
// (the question in the battle bar or the resolving card brings it back).
// Any other question (yes/no, top or bottom, which circle) shows the cards it is about that aren't on the field (a card in the
// drop zone or deck), answered with the dock's buttons or on the board; a circle choice keeps the panel off that side's field
export function ChoicePanel({ board, side }: { board: BoardModel; side: PlayerId }) {
  const { s, choice, choicePicks, toggleChoicePick, fieldChoice, choiceMin, setChoiceMin, log } = board;
  const t = useT();
  if (board.botTurn || !board.showQuestions || board.shownMin || board.holding) return null;
  if (!choice) return board.waitingAway.length && !board.menuOpen && s.awaiting?.prompt
    ? <ShownCards board={board} side={side} top={false} prompt={t(s.awaiting.prompt)} uids={board.waitingAway} light="source" /> : null;
  if (choice.kind !== "cards") {
    const away = (choice.cards ?? []).filter((u) => { const at = findCard(s, u); return at && !at.circle; });
    if (!away.length) return null;
    const ours = choice.kind !== "circle" || choice.side === board.actor;
    return <ShownCards board={board} side={ours ? side : other(side)} top={choice.kind === "circle" && ours} prompt={t(choice.prompt)} uids={away} />;
  }
  if (fieldChoice || choiceMin) return null;
  const res = s.resolving, src = res ? findCard(s, res.uid) : undefined;
  const start = res ? log.map((e) => e.text.key === "log.abilityStart" && e.cardUid === res.uid).lastIndexOf(true) : -1;
  const done = start < 0 ? [] : log.slice(start + 1).filter((e) => e.text.key !== "log.shuffle").slice(-STEPS_SHOWN);
  const at = choice.options.map((u) => locate(s, u));
  const from = at[0];
  const whole = from && at.every((a) => a?.player === from.player && a.zone === from.zone)
    && (PUBLIC.includes(from.zone) || (from.zone === "hand" && from.player === board.actor));
  const list = whole ? (s.players[from.player][from.zone as "drop"] as CardInstance[]) : choice.options.map((u) => findCard(s, u)!.inst);
  // Choices from several zones (drop zone or soul, hand or drop zone): each card says where it is
  const zones = new Set(at.map((a) => a?.zone));
  const zoneOf = (uid: string) => { const z = locate(s, uid)?.zone; return z && ZONE_TAGS.includes(z) ? t(`zone.${z}` as "zone.drop") : undefined; };
  return (
    <section className={`choice-panel over-${side}`}>
      <div className="choice-head">
        {res && <span className="kind">{res.ability.kind}</span>}
        <span className="nm">{src ? db[src.inst.key].name : ""}</span>
        <button className="btn" onClick={() => setChoiceMin(true)}>{t("btn.hide")}</button>
      </div>
      <div className="choice-steps">
        {done.map((e, i) => <span key={i} className="step-done">✓ {t(e.text)}</span>)}
        <span className="step-now">{t(choice.max > 1 ? "choice.nowMany" : "choice.now")}</span>
      </div>
      <p className="choice-q">{t(choice.prompt)}</p>
      <div className="choice-cards">
        {list.map((c) => {
          const can = choice.options.includes(c.uid);
          return (
            <div key={c.uid} className={`choice-card ${can ? "" : "off"}`}>
              <ModalCard inst={c} picked={choicePicks.includes(c.uid)} light={can && !choicePicks.includes(c.uid) ? "can" : undefined} dim={!can} onClick={() => (can ? toggleChoicePick(c.uid) : board.setInspect(c.uid))} />
              <span className="choice-nm">{db[c.key].name}</span>
              {zones.size > 1 && <span className="choice-zone">{zoneOf(c.uid)}</span>}
            </div>
          );
        })}
      </div>
      {list.length > choice.options.length && <span className="mute">{t("choice.dimmed")}</span>}
    </section>
  );
}

// top: on phones the sheet comes down from the top, over the opponent's field, so our circles stay free to tap.
// Also the cards of abilities waiting to be used that aren't on the field: tapping one opens its menu (Use / Skip)
function ShownCards({ board, side, top, prompt, uids, light }: { board: BoardModel; side: PlayerId; top: boolean; prompt: string; uids: string[]; light?: Light }) {
  const t = useT();
  const res = board.s.resolving, src = res ? findCard(board.s, res.uid) : undefined;
  const cards = uids.map((u) => findCard(board.s, u)!.inst);
  return (
    <section className={`choice-panel over-${side} ${top ? "from-top" : ""}`}>
      <div className="choice-head">
        {src && <span className="kind">{res!.ability.kind}</span>}
        <span className="nm">{src ? db[src.inst.key].name : ""}</span>
        <button className="btn" onClick={() => board.setShownMin(true)}>{t("btn.hide")}</button>
      </div>
      <div className="shown-body">
        <div className="choice-cards">
          {cards.map((c) => (
            <div key={c.uid} className="choice-card">
              <ModalCard inst={{ ...c, faceUp: true }} light={light} onClick={() => board.setInspect(c.uid)} />
              {!prompt.includes(db[c.key].name) && <span className="choice-nm">{db[c.key].name}</span>}
            </div>
          ))}
        </div>
        <p className="choice-q">{prompt}</p>
      </div>
    </section>
  );
}

// Dialog for viewing cards in a zone (click a G zone card to stride/call a G guardian), ordered from the top card
// The deck can be viewed while watching a replay, and both decks before Start (sorted by grade like the deck screen, not revealing the draw order)
// Damage: the face-down (Counter Blasted) cards are dimmed
// The G zone shows only face-down cards (played ones are already shown face up next to the G zone), in deck order; drag a card onto another to reorder (onMoveG saves it to the deck)
// opponent: the other player's side online, whose face-down G zone this player may not look at
export function PileModal({ board, started, decks, onMoveG, opponent }: { board: BoardModel; started: boolean; decks: Record<PlayerId, Deck>; onMoveG?: (p: PlayerId, from: string, to: string) => void; opponent?: PlayerId }) {
  const { s, pile, setPile, clickPileCard } = board;
  const t = useT();
  if (!pile) return null;
  const preview = pile.zone === "deck" && !started;
  const gOrder = Object.keys(decks[pile.player].g_zone);
  const rank = (key: string) => { const i = gOrder.indexOf(key); return i < 0 ? gOrder.length : i; };
  const list = preview ? [...s.players[pile.player].deck].sort((a, b) => byGradeThenName(a.key, b.key))
    : pile.zone === "gZone" ? s.players[pile.player].gZone.filter((c) => !c.faceUp).sort((a, b) => rank(a.key) - rank(b.key))
    : pile.zone === "rcSoul" ? s.players[pile.player].circles[pile.circle!]?.soul ?? []
    : s.players[pile.player][pile.zone];
  const p = pile.player;
  const drop = pile.zone === "gZone" && onMoveG && !board.readOnly
    ? (to: string) => (uid: string) => { const from = list.find((c) => c.uid === uid)?.key; if (from) onMoveG(p, from, to); }
    : undefined;
  const close = () => setPile(null);
  const healing = pile.zone === "damage" && board.trig?.kind === "heal" && board.mode?.kind === "trigger" && !!board.mode.powerTo;
  return (
    <Modal title={healing ? `${t("modal.pile", { zone: { key: `pile.${pile.zone}` }, n: list.length })}: ${t("tip.heal")}` : t("modal.pile", { zone: { key: `pile.${pile.zone}` }, n: list.length })} onClose={close}>
      {pile.zone === "deck" && !board.readOnly && !preview ? <span className="mute">{t("modal.deckHidden")}</span>
        : pile.zone === "gZone" && pile.player === opponent ? <span className="mute">{t("modal.gZoneHidden")}</span> : list.map((c) => (
        <ModalCard key={c.uid} inst={c} light={board.lightOf(c.uid)} dim={pile.zone === "damage" && !c.faceUp} onClick={() => clickPileCard(pile.player, pile.zone, c)} onDrop={drop?.(c.key)} />
      ))}
    </Modal>
  );
}
