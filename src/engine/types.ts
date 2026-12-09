// The game's core data structures; every part (UI, bot, tutorial, replay) talks through these types
import type { Msg } from "../i18n/msg";

// ---------- Cards (read from content/cards/**/*.yaml) ----------

export type AbilityKind = "AUTO" | "ACT" | "CONT" | "STRIDE" | "ULTIMATE STRIDE" | "G GUARDIAN";
export type CardType = "normal" | "trigger" | "g-unit" | "g-guardian";

export interface Ability {
  kind: AbilityKind;
  zone?: string;       // "VC" | "RC" | "GC" | "VC/RC" | "hand" | "G zone" | "drop"
  timing?: string;     // timing code, see vocabulary.md
  cond?: string[];
  cost?: string[];
  effect: string[];
  optional?: boolean;  // AUTO that can be declined even without a cost (cards created in the app)
  follows?: boolean;   // builds on the ability before it (e.g. needs what that one did); display only: indented under it
  fromCont?: boolean;  // granted by a CONT (computed again after every change, see cont.ts)
  untilBattleEnd?: boolean;   // granted until the end of the battle (grant(…, until=battle-end))
}

export interface Card {
  key: string;         // card code = the first part of ids[0], e.g. "G-CHB03/S11TH"
  ids: string[];
  name: string;
  format: string[];
  type: CardType;
  trigger?: "critical" | "heal" | "stand" | "draw";
  grade: number;
  power?: number;      // G units store the printed value (15000) and powerPlus = true
  powerPlus?: boolean;
  shield?: number;     // not on the card (grade 3, G units) = 0
  critical?: number;
  skill?: "boost" | "intercept" | "twin-drive" | "triple-drive";   // skill icon on the card
  triggerPower?: number;   // Power on the trigger icon (the trigger_power field in the card file)
  race: string;
  clan: string;
  nation?: string;     // derived when the card is loaded (content/nations.yaml); "all" = Cray Elemental; unset = unknown
  abilities: Ability[];
  image?: string;      // image URL (Supabase Storage), if any
  text: string;        // ability text (the text field of the card file)
}

// ---------- Decks ----------

export interface Deck {
  id: string;
  name: string;
  format: string;
  starter: string;
  main: Record<string, number>;     // card code → count
  g_zone: Record<string, number>;
  sleeve?: string;                  // path in the card-images bucket; unset = that side's default sleeve (data/sleeves.ts)
  g_sleeve?: string;
  cover?: string;                   // card code used as the deck cover (the first card added); "" = none; unset = chosen automatically (older decks)
}

// ---------- Game state ----------

export type PlayerId = "me" | "bot";
export type Circle = "vc" | "front_left" | "front_right" | "back_left" | "back_center" | "back_right";
export type Phase = "setup" | "stand" | "draw" | "ride" | "main" | "battle" | "end";

export interface CardInstance {
  uid: string;          // unique for the whole game
  key: string;          // card code
  rested: boolean;
  faceUp: boolean;
  hollowed: boolean;
  wasHollowed?: boolean;   // it was hollowed when it last changed zone ("when this hollowed unit is retired")
  mods: Mod[];

  usedThisTurn: string[];   // 1/Turn abilities already used (ability key)
  grants?: Ability[];       // abilities granted by other cards (end at end of turn or on zone change)
  leaving?: boolean;    // a delayed effect will remove it from the field at the end of the turn (e.g. retire the called units)
  gen?: number;         // how many times it changed zone: a card that changes zone is a new card, so abilities that followed the old one lose it
  soul?: CardInstance[];   // a rear-guard's own soul (cards under it): moves with the unit between circles, goes to the drop zone when it leaves the field
  placed?: boolean;     // in the deck: an ability put it in its place or looked at it there (cleared by a shuffle); luck never moves it (luck.ts)
}

// A change on a unit: a stat, or a mark rules read (no-hit: can't be hit; resist: the opponent's effects can't choose it;
// lost-all: lost all abilities; lb-change / cost-zero: ref names the vanguard ability changed, as "<uid>:<ability key>").
// until: cont = from a CONT ability, computed again after every change; field = as long as the unit stays where it is
export interface Mod {
  stat: "power" | "critical" | "shield" | "drive" | "intercept" | "boost" | "no-hit" | "resist" | "lost-all" | "lb-change" | "cost-zero";
  value: number;
  source: string;
  until: "battle-end" | "turn-end" | "cont" | "field";
  ref?: string;
}

export interface PlayerState {
  circles: Partial<Record<Circle, CardInstance>>;
  heart?: CardInstance;
  mate?: CardInstance;       // Legion: the card placed beside the vanguard (its Power adds when the vanguard attacks)
  locked?: Partial<Record<Circle, CardInstance>>;   // locked cards: face down on their circle, not units (nothing can be called there); unlocked at the end of the owner's turn
  legionTurn?: number;       // the turn this player last Legioned (once per turn)
  guardian: CardInstance[];
  hand: CardInstance[];
  deck: CardInstance[];
  drop: CardInstance[];
  soul: CardInstance[];
  damage: CardInstance[];
  gZone: CardInstance[];
  bind: CardInstance[];
  removed: CardInstance[];   // removed from the game (e.g. the G assist cost)
  rodeLastTurn?: boolean;    // a unit was ridden on this player's VC during their preceding turn (Sebreeze)
  ultimateStrode?: boolean;  // the G unit on VC came by ultimate stride: the whole G zone is removed when it returns (rules 6.6.3.5)
  soulDroppedThisTurn?: number;   // cards put into the drop zone from the soul this turn (soul-dropped-this-turn)
  noSentinelGuard?: boolean;   // can't call sentinels from hand to GC for the rest of this turn (Aphross)
  souledThisTurn?: number;   // cards put into the soul by an ability this turn (souled-this-turn)
  damagedThisTurn?: number;  // cards put into the damage zone this turn (damaged-this-turn)
  effects?: { code: string; lastTurn: number }[];   // effects the player has (not a unit), e.g. Honoly's attack tax; they end after turn lastTurn
  luck?: number;             // set only for a player with luck (the Nightmare bot): the chance in % that a check with no trigger finds one (luck.ts)
  luckMisses?: number;       // with luck: checks in a row with no trigger since luck was last 0; the next one adds luckMisses × luckStep (luck.ts)
}

// Zones as move events name them (G = the G zone, GC = the guardian circle)
export type Zone = "hand" | "deck" | "drop" | "soul" | "RC-soul" | "damage" | "bind" | "G" | "VC" | "RC" | "GC" | "removed";

// A card moved from one zone to another (every move sends one, see zones.ts)
export interface MoveEvent {
  kind: "move";
  player: PlayerId;
  uid: string;
  key: string;
  from: Zone;
  to: Zone;
  by?: "retire" | "hollow" | "draw" | "drive-check" | "damage-check" | "heal" | "revelation";   // how: retired (hollow = by the Hollow keyword), drawn, a check, healed, the Revelation keyword
  as?: "g-guardian-cost" | "g-assist" | "stride-cost";   // discarded to pay this cost / removed from hand by G assist
  cause?: PlayerId;                // moved by an ability (its effect or cost) of this player; unset = by the rules (battle, calling over a unit, …)
  causeKey?: string;               // the card whose ability moved it
  grants: Ability[];               // abilities the card had been granted on the board (it may still trigger them as it leaves)
}

// Game events AUTO abilities listen for (matching the timing codes in vocabulary.md)
export type TriggerEvent =
  | MoveEvent
  | { kind: "stride"; player: PlayerId; uid: string; key: string }
  | { kind: "ridden-upon"; player: PlayerId; uid: string; key: string; riderKey: string }   // key: the vanguard ridden upon; riderKey: the card that rode
  | { kind: "legion"; player: PlayerId; uid: string }   // uid = the vanguard that Legioned
  | { kind: "attack"; player: PlayerId; uid: string; key: string; circle: Circle; target: Circle }
  | { kind: "boost"; player: PlayerId; uid: string; key: string; boostedUid: string; boostedKey: string; boostedCircle: Circle }   // uid = the booster
  | { kind: "attack-hit"; player: PlayerId; uid: string; key: string; boosterUid?: string; target: Circle; notHit?: boolean }   // notHit: attack-hit-always (Bandit Rum): only its own "when this unit's attack hits" abilities
  | { kind: "turn-end"; player: PlayerId }   // the end phase, after the G unit returns (player = the turn player)
  | { kind: "battle-end"; player: PlayerId; attackerUid: string; attackerCircle: Circle; boosterUid?: string; target: Circle }
  | { kind: "phase-start"; player: PlayerId; phase: "turn" | "ride" | "main" | "battle" }   // turn: the beginning of the turn, before the stand phase
  | { kind: "rest"; player: PlayerId; uid: string; key: string; cause: PlayerId; causeUid: string; revelation?: boolean }   // a unit was [Rest]ed by an effect of this player's card (causeUid)
  | { kind: "shuffle"; player: PlayerId }   // the player shuffled their deck by their own card's effect
  | { kind: "guard-step"; player: PlayerId }
  | { kind: "drive-step"; player: PlayerId };   // the drive step begins; player = the attacker   // the guard step begins; player = the one being attacked

// Abilities waiting in the check timing queue
export interface QueueEntry {
  owner: PlayerId;
  uid: string;
  key: string;          // index of the ability on the card, or "g<n>" for granted abilities
  ability: Ability;
  event?: TriggerEvent;
  more?: TriggerEvent[];   // a 1/turn ability triggered again while waiting: one offer, and any of these events can be "that card"
  label: string;
  optional: boolean;    // can be declined (has a cost, or a "may" effect)
  blocked?: boolean;    // can't be used right now (marked while it waits): not offered while others can go first
  passed?: boolean;     // waiting when its owner pressed next: declined if optional, resolved in order if forced (abilities triggered later are still offered)
  carry?: { done: Record<string, Done[]>; at: "battle-end" | "turn-end" };   // the rest of an ability delayed by at= (see Delayed): what its earlier steps did
  gen?: number;         // the source card's CardInstance.gen when it triggered (or was last followed): a different gen = a new card
  moment?: number;      // when it triggered (GameState.moment): abilities with the same moment triggered together
}

// A card an ability step acted on, remembered under a tag (souled, called, returned, charged, stood, milled) so later steps can refer to it
export interface Done { uid: string; key: string; gen?: number }   // gen: the card's CardInstance.gen then (it is a new card once that changes)

// The rest of an ability that waits for a later moment ("at the end of that battle / turn, ..."), queued as a forced ability then
export interface Delayed { at: "battle-end" | "turn-end"; entry: QueueEntry }

// cards (yesno, option, circle): the cards the question is about, shown to the player answering when they aren't on the field
export type Choice =
  | { kind: "yesno"; prompt: Msg; cards?: string[] }
  | { kind: "option"; prompt: Msg; options: string[]; cards?: string[] }
  | { kind: "cards"; prompt: Msg; options: string[]; min: number; max: number; bonus?: { stat: "power" | "shield" | "critical"; value: number }; by?: PlayerId }   // by: the opponent answers instead of the ability's owner
  | { kind: "circle"; prompt: Msg; side: PlayerId; options: Circle[]; cards?: string[]; forced?: boolean; by?: PlayerId };

export interface Resolving extends QueueEntry {
  ops: string[];
  i: number;
  asked: boolean;
  choice?: Choice;
  answer?: { uids?: string[]; to?: Circle; option?: string };
  local: Record<string, string | number | undefined>;
  done: Record<string, Done[]>;   // what the steps so far did, by tag (see Done)
  usedCircles: Circle[];
  confirmed?: boolean;  // the player already chose to use it (don't ask again)
  thatCards?: string[]; // a 1/turn ability triggered by several cards at once: any of them can be "that card", since only one trigger can resolve this turn
}

export interface GameState {
  seed: number;
  rngState: number;
  turn: number;
  turnPlayer: PlayerId;
  firstPlayer: PlayerId;
  phase: Phase;
  step?: string;
  players: Record<PlayerId, PlayerState>;
  nextUid: number;
  mulliganDone: PlayerId[];
  rodeThisTurn: boolean;            // the normal ride of the ride step is used up
  riddenThisTurn?: boolean;         // a unit was ridden on the turn player's VC this turn (also by an effect)
  strodeThisTurn: boolean;
  battlesThisTurn?: number;         // battles started this turn, counting the current one (attack-count)
  vcAttacksThisTurn?: number;       // attacks by the turn player's vanguard this turn
  battle?: Battle;
  events: TriggerEvent[];           // events not yet checked for which AUTO abilities trigger
  queue: QueueEntry[];              // check timing queue
  moment?: number;                  // counts the moments abilities can trigger at: each action, each step of an ability, each step of the rules
  delayed?: Delayed[];              // ability parts waiting for the end of the battle / turn
  resolving?: Resolving;            // the ability currently resolving
  resume?: string;                  // game step to continue once the queue is empty
  awaiting?: Decision;              // if set = the game is waiting for this player to decide
  ordering?: PlayerId;              // the player was asked to pick the order of their pending abilities: the last forced one waits for a click too, so the effect of the one just used is seen first
  winner?: PlayerId;
  noTriggers?: boolean;             // checks reveal cards without their trigger effects (combo lab boards, so results don't depend on luck)
}

export interface Battle {
  attacker: Circle;
  booster?: Circle;
  boosterUid?: string;              // the boosting unit: its Power counts only while it stays on its circle
  target: Circle;
  drivesLeft: number;
  damageLeft: number;
  hit?: boolean;
  checkCard?: CardInstance;         // the card revealed for a check (not yet in hand/damage)
  pendingTrigger?: { owner: PlayerId; kind: "critical" | "heal" | "stand" | "draw"; during: "drive" | "damage"; power: number };
  noHit?: boolean;
  guardGradeBan?: number;           // the defender can't call units of this grade or greater from hand to GC this battle (Yggdrasil)
  checkReplaced?: boolean;          // the next damage check is replaced (Bufoo binds itself instead)
  replaceAsked?: number;            // damageLeft when the defender was last offered to replace a damage check
  triggers?: { card: CardInstance; during: "drive" | "damage"; done: boolean }[];   // triggers revealed in this battle (shown on the battle bar)
}

// ---------- Decisions / actions ----------
// The engine says what it's waiting for (Decision); the player/bot/tutorial answers with an Action

export interface Decision {
  player: PlayerId;
  kind: Action["type"];
  prompt?: Msg;
  options?: Action[];               // when the options are limited, the bot and UI use this list
  choice?: Choice;                  // choices of the resolving ability
}

export type Action =
  | { type: "mulligan"; returnUids: string[] }
  | { type: "next-phase" }
  | { type: "ride"; uid: string }
  | { type: "stride"; gUid: string; discardUids: string[] }
  | { type: "call"; uid: string; to: Circle }
  | { type: "move"; from: Circle; to: Circle }
  | { type: "attack"; attacker: Circle; target: Circle; booster?: Circle }
  | { type: "guard"; uids: string[]; intercept?: Circle[] }
  | { type: "end-guard" }
  | { type: "call-g-guardian"; gUid: string; discardUid: string }
  | { type: "activate"; cardUid: string; abilityIndex: number }
  | { type: "order-queue"; index: number; ask?: boolean }   // ask = ask the cost/"may" choice first (not counted as confirmed)
  | { type: "decline-queue"; index: number }
  | { type: "pass-queue" }
  | { type: "select-target"; uids: string[]; to?: Circle }
  | { type: "choose"; option: string }
  | { type: "trigger-target"; powerTo: Circle; extraTo?: Circle; healUid?: string }

// ---------- Action results ----------

export interface GameEvent {
  code: string;         // event code, matching the timing codes in vocabulary.md, e.g. "to-drop(own, from=RC)"
  player: PlayerId;
  cardUid?: string;
  causeIndex?: number;  // index of the causing event, used to build a nested history
  text: Msg;            // text for the play history (translated when shown)
}
