// Timings: which game event an AUTO ability waits for, e.g. enter(RC, self, from=hand) or to-drop(self, from=soul).
// Card moves are one event (MoveEvent: from, to, by, as); enter / to-drop / to-soul / retired / discarded are names for common moves,
// and move(who, from=…, to=…) covers any other.
import { quoted, type Code } from "../code";
import type { CardDB } from "../rules";
import type { MoveEvent, PlayerId, TriggerEvent } from "../types";
import { cardMatches } from "./filters";
import type { TimingSpec } from "./types";

const side = (target: string | undefined, e: { target: string }) => !target || target === (e.target === "vc" ? "VC" : "RC");

// Whose card moved: self (this card), own (any of ours), other-own (ours but not this one), opp (the opponent's)
function whose(who: string | undefined, e: MoveEvent, uid: string, owner: PlayerId): boolean {
  if (who === "self") return e.uid === uid;
  if (who === "own") return e.player === owner;
  if (who === "other-own") return e.player === owner && e.uid !== uid;
  if (who === "opp") return e.player !== owner;
  return false;
}

// A by= that names cards (name("…"), a clan) rather than a way of moving
export const isCardFilter = (by: string) => /\(|^[A-Z]/.test(by);

// A move matching the code's from= / by= / as= / filter= (each only checked when given)
function moveOk(e: TriggerEvent, c: Code, db: CardDB): e is MoveEvent {
  if (e.kind !== "move") return false;
  const n = c.named;
  if (n.from && n.from !== e.from) return false;
  // by=own-effect-or-cost: an effect or cost of the moved card's owner (Hollow retiring it counts: it's that card's own ability)
  if (n.by === "own-effect-or-cost") { if (e.by !== "hollow" && e.cause !== e.player) return false; }
  // by=name("Sea Rumble Banshee"): moved by the ability of a card matching this filter
  else if (n.by && isCardFilter(n.by)) { if (!e.causeKey || !cardMatches(db[e.causeKey], n.by, { db })) return false; }
  else if (n.by && n.by !== e.by) return false;
  if (n.as && n.as !== e.as) return false;
  return !n.filter || cardMatches(db[e.key], n.filter, { db });
}

export const TIMINGS: Record<string, TimingSpec> = {
  enter: {
    forms: ["enter(RC, self)", "enter(VC, self)", "enter(VC/RC, self)", "enter(GC, self)", "enter(RC, self, from=hand)", "enter(RC, other-own, from=drop)", "enter(RC, own, from=drop)",
      "enter(RC, other-own, from=drop, filter={filter})", "enter(VC, own, filter={filter})", "enter(VC, opp, filter={filter})", 'enter(RC, self, by=name("$"))'],
    text: "A card is placed on a circle (VC/RC: either; from= where it came from)",
    matches: (e, c, uid, owner, db) => moveOk(e, c, db) && c.pos[0].split("/").includes(e.to) && whose(c.pos[1], e, uid, owner),
  },
  move: {
    forms: ["move(self, from=hand, to=drop)", "move(own, from=deck, to=drop)", "move(opp, from=RC, to=drop)", "move(own, to=bind, filter={filter})",
      "move(own, from=deck, to=hand, by=draw)", "move(own, to=hand, by=drive-check)", "move(own, to=damage, by=damage-check)", "move(own, from=damage, to=drop, by=heal)"],
    text: "A card moves between zones (who: self / own / other-own / opp; from= and to= a zone: hand, deck, drop, soul, damage, bind, G, VC, RC, GC; by= retire, hollow, draw, drive-check, damage-check, or heal)",
    matches: (e, c, uid, owner, db) => moveOk(e, c, db) && (!c.named.to || c.named.to === e.to) && whose(c.pos[0], e, uid, owner),
  },
  stride: {
    forms: ["stride(own)", 'stride(own, filter=name("$"))'], text: "We stride a G unit (filter on its original card name)",
    matches: (e, c, _u, owner, db) => e.kind === "stride" && e.player === owner && (!c.named.filter || db[e.key].name.includes(quoted(c.named.filter))),
  },
  // attack-hit(self | own, filter=… | boosted, target=VC): this unit's / our matching unit's / the unit this card boosted's attack hits
  "attack-hit": {
    forms: ["attack-hit(self)", "attack-hit(self, target=VC)", "attack-hit(own, filter={filter}, target=VC)", "attack-hit(boosted, target=VC)"],
    text: "An attack hits: this unit's (self), our unit's matching filter= (own), or the unit this card boosted (boosted); target= VC or RC",
    matches: (e, c, uid, owner, db) => {
      if (e.kind !== "attack-hit" || !side(c.named.target, e)) return false;
      if (e.notHit) return c.pos[0] === "self" && e.uid === uid;   // attack-hit-always: only the attacker's own abilities
      const fits = !c.named.filter || cardMatches(db[e.key], c.named.filter, { db });   // filter= on the attacking unit
      if (c.pos[0] === "own") return e.player === owner && fits;
      if (c.pos[0] === "boosted") return e.boosterUid === uid && fits;
      return e.uid === uid;
    },
  },
  "to-soul": {
    forms: ["to-soul(own)"], text: "A card is put into our soul (once per card)",
    matches: (e, c, uid, owner, db) => moveOk(e, c, db) && e.to === "soul" && e.from !== "soul" && whose(c.pos[0], e, uid, owner),
  },
  "turn-end": { forms: ["turn-end"], text: "The end of the turn", matches: (e) => e.kind === "turn-end" },
  "ridden-upon": {
    forms: ["ridden-upon(self)", "ridden-upon(self, by={filter})", "ridden-upon(self, by=same-clan)"],
    text: "This vanguard is ridden upon (by= the card that rides it; same-clan: a card of this card's clan, as Forerunner needs)",
    matches: (e, c, uid, _o, db) => e.kind === "ridden-upon" && e.uid === uid && (!c.named.by
      || (c.named.by === "same-clan" ? db[e.riderKey].clan === db[e.key].clan : cardMatches(db[e.riderKey], c.named.by, { db }))),
  },
  attack: {
    forms: ["attack(self)", "attack(self, target=VC)", "attack(own-VC)", "attack(own-VC, filter={filter})"], text: "This unit (or our vanguard, filter= which) attacks",
    matches: (e, c, uid, owner, db) => e.kind === "attack" && (c.pos[0] === "own-VC"
      ? e.player === owner && e.circle === "vc" && (!c.named.filter || cardMatches(db[e.key], c.named.filter, { db }))
      : e.uid === uid && side(c.named.target, e)),
  },
  // drive-check(self, filter=…): our vanguard's drive check reveals a matching card (only a vanguard drive checks)
  "drive-check": {
    forms: ["drive-check(self, filter={filter})"], text: "This vanguard's drive check reveals a card (filter= which)",
    matches: (e, c, _u, owner, db) => e.kind === "move" && e.by === "drive-check" && e.player === owner && (!c.named.filter || cardMatches(db[e.key], c.named.filter, { db })),
  },
  attacked: {
    forms: ["attacked(own-VC)"], text: "Our vanguard is attacked",
    matches: (e, c, _u, owner) => e.kind === "attack" && e.player !== owner && c.pos[0] === "own-VC" && e.target === "vc",
  },
  // boost(self, target=VC, filter=…): this unit boosts (a vanguard / a rear-guard; filter= on the boosted unit)
  boost: {
    forms: ["boost(self)", "boost(self, target=VC)", "boost(self, target=VC, filter={filter})", "boost(self, filter={filter})"],
    text: "This unit boosts (target= VC or RC: the boosted unit's circle; filter= on the boosted unit)",
    matches: (e, c, uid, _o, db) => e.kind === "boost" && e.uid === uid && side(c.named.target, { target: e.boostedCircle })
      && (!c.named.filter || cardMatches(db[e.boostedKey], c.named.filter, { db })),
  },
  // boosted(self, by=Granblue): this unit is boosted (by= a filter on the booster)
  boosted: {
    forms: ["boosted(self)", "boosted(self, by={filter})"], text: "This unit is boosted (by= on the boosting unit)",
    matches: (e, c, uid, _o, db) => e.kind === "boost" && e.boostedUid === uid && (!c.named.by || cardMatches(db[e.key], c.named.by, { db })),
  },
  "battle-end": {
    forms: ["battle-end(self, did=attack)", "battle-end(self, did=attack-VC)", "battle-end(self, did=boost-RC)"],
    text: "The end of a battle in which this unit attacked (a vanguard) or boosted a rear-guard",
    matches: (e, c, uid) => e.kind === "battle-end" && (
      c.named.did === "attack-VC" ? e.attackerUid === uid && e.target === "vc"
        : c.named.did === "attack" ? e.attackerUid === uid
          : c.named.did === "boost-RC" ? e.boosterUid === uid && e.attackerCircle !== "vc" : false),
  },
  "to-drop": {
    forms: ["to-drop(self, from=soul)", "to-drop(self, from=RC, by=hollow)", "to-drop(own, from=RC)", "to-drop(own, from=RC, filter={filter})", "to-drop(self, from=RC, by=own-effect-or-cost)"], text: "A card is put into the drop zone (from=, by= how; own-effect-or-cost: by an effect or cost of its owner's card, Hollow included)",
    matches: (e, c, uid, owner, db) => moveOk(e, c, db) && e.to === "drop" && whose(c.pos[0], e, uid, owner),
  },
  retired: {
    forms: ["retired(self, from=RC)", "retired(own)"], text: "A unit is retired (by an effect, a cost, the rules, or Hollow)",
    matches: (e, c, uid, owner, db) => moveOk(e, c, db) && e.to === "drop" && (e.by === "retire" || e.by === "hollow") && whose(c.pos[0], e, uid, owner),
  },
  discarded: {
    forms: ["discarded(self, from=hand, as=g-guardian-cost)", 'discarded(self, from=hand, as=g-guardian-cost, by=name("$"))', "discarded(self)"],
    text: "This card is discarded from hand (as= for which cost; by= the card whose cost it pays, e.g. the G guardian being called)",
    matches: (e, c, uid, owner, db) => moveOk(e, c, db) && e.from === "hand" && e.to === "drop" && whose(c.pos[0], e, uid, owner),
  },
  legion: {
    forms: ["legion(self)", "legion(own-VC)"], text: "This unit Legions (self), or our vanguard Legions (own-VC)",
    matches: (e, c, uid, owner) => e.kind === "legion" && e.player === owner && (c.pos[0] === "own-VC" || e.uid === uid),
  },
  shuffle: {
    forms: ["shuffle(opp, by=own-effect)"], text: "The opponent (opp) or we (own) shuffle the deck by an effect of their own card",
    matches: (e, c, _u, owner) => e.kind === "shuffle" && (c.pos[0] === "opp" ? e.player !== owner : e.player === owner),
  },
  "removed-for-g-assist": {
    forms: ["removed-for-g-assist(self)"], text: "This card is removed from the hand by the G assist step",
    matches: (e, _c, uid) => e.kind === "move" && e.uid === uid && e.from === "hand" && e.to === "removed" && e.as === "g-assist",
  },
  "phase-start": { forms: ["phase-start(turn, own)", "phase-start(ride, own)", "phase-start(main, own)", "phase-start(battle)"], text: "Our turn (its beginning) / ride / main / battle phase starts", matches: (e, c, _u, owner) => e.kind === "phase-start" && e.player === owner && e.phase === c.pos[0] },
  // STRIDE / G GUARDIAN abilities: the rules (game.ts) use them in their step. As an AUTO, step(guard, own-attacked):
  // the guard step of a battle where our unit is attacked begins (Skeleton Assault Soldier from the bind zone)
  step: {
    forms: ["step(guard, own-attacked)"], ruleForms: ["step(stride, own)", "step(guard, opp)"], text: "Used in this step by the rules (STRIDE, G GUARDIAN); as an AUTO, step(guard, own-attacked): the guard step of a battle in which our unit is attacked begins",
    matches: (e, c, _u, owner) => e.kind === "guard-step" && c.pos[0] === "guard" && c.pos[1] === "own-attacked" && e.player === owner,
  },
};
