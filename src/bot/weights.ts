// Every hand-set number the bot scores with, in one place. Unit: about "1 card" unless a line says otherwise.
// Main goal the numbers serve: deal as much damage as possible, make as many attacks that can hit as possible,
// and when an attack can't hit, make it as strong as possible.
// Game facts (5000 per Shield step, 6 damage to lose, typical vanguard Power) stay in the code that uses them.

// ---------- Board score (eval.ts): judges every simulated game at the end of the turn ----------
export const BOARD = {
  win: 60,                                   // a finished game, won (+) or lost (−)
  // Cost of sitting at damage 0..5. Each damage is worth about 2 cards, more than retiring any rear-guard, so a hit on the
  // vanguard always beats a hit on a rear-guard; the step from 4 to 5 is the largest, since at 5 one more hit loses
  damage: [0, 2, 4, 6, 8.5, 12],
  vanguardGrade: 1.4,                        // per grade of the vanguard (a G unit counts its heart): a lower grade can't call higher grades or stride
  counterBlastFirst: 0.2,                    // each of the first 2 face-up damage cards (CB for combos and off-turn G guardians); small,
                                             // since every damage dealt also hands the opponent one CB
  counterBlastMore: 0.15,                    // each face-up damage card beyond 2
  sentinelAtDamage4: 0.4,                    // a known sentinel in hand while at damage 4 or more
  unboostedBack: 0.4,                        // a back-row unit that can't boost counts this share of its unit value
  columnHits: 0.6,                           // per front-row column (attacker + booster) whose Power reaches the opponent's vanguard:
                                             // an attack that can hit
  columnPer5000: 0.15,                       // per 5000 a column goes over the opponent's vanguard (at most columnPer5000Max steps):
                                             // a stronger attack, worth less than one more attack that can hit
  columnPer5000Max: 2,
  generationBreak: 0.25,                     // per Generation Break level
  faceDownG: 0.08,                           // per face-down card in the G zone
  soul: 0.06, soulMax: 5,                    // per soul card, up to soulMax
  drop: 0.02, dropMax: 15,                   // per drop zone card, up to dropMax
  lowDeck: 0.35, lowDeckBelow: 10,           // per card the deck has under lowDeckBelow (running out loses)
};

// ---------- Hand cards (knowledge.ts keepValue): what a card in hand is worth ----------
export const HAND = {
  unknown: 0.9,                              // a card the bot can't see
  gCard: 2,                                  // a G card in hand
  base: 0.55,                                // any card
  per10000Shield: 0.55,                      // plus this per 10000 printed Shield
  sentinel: 0.9,                             // plus this for a sentinel
  paysGGuardian: 0.35,                       // plus this when it can pay a face-down G guardian's cost
  nextRide: 1.6,                             // the one card of the grade to ride next turn
  nextRideSpare: 0.1,                        // other cards of that grade
  strideReserve: 3,                          // a card kept to pay next turn's stride cost
  strideGradeExtra: 1,                       // per grade a card counts above its own when paying a stride cost (with G units in the G zone)
  // Picking which cards to keep for the stride cost: cost per card = Shield / 10000 (+ this for a sentinel); lower is kept
  reserveSentinelCost: 2,
  strideDiscardExtra: 0.05,                  // added per card when choosing stride discards, so fewer cards win ties
  spareBelow: 0.95,                          // a discard cost is paid only if the hand has a card worth less than this
};

// ---------- Units on the board (knowledge.ts unitValue, intel.ts unitThreat) ----------
export const UNIT = {
  base: 0.35,                                // any unit on RC
  per25000Power: 1,                          // plus this per 25000 printed Power
  leaving: 0.1,                              // a unit removed at the end of the turn
  interceptCost: 1.1,                        // intercepting costs this times the unit's value
};

export const THREAT = {                      // how dangerous an opponent's unit is (which one to retire)
  base: 0.3,
  per20000Power: 1,
  attackAbility: 0.5,                        // per attack / battle-end / boost ability whose cost can be paid now
  booster: 0.3,                              // a booster behind an attacker
  notYetAttacked: 0.5,                       // on the opponent's turn: a standing unit that can still attack
  leaving: 0.1,
};

// ---------- Ride and stride (knowledge.ts) ----------
export const RIDE = {
  vanguardAbility: 1.0,                      // per ability that works on VC
  rearGuardAbility: -0.4,                    // per ability that works on RC (better kept to call)
  mixedRearGuard: -1.5,                      // once more when it also has vanguard abilities (a card with only vanguard abilities is ridden first)
  perNameDemand: 1,                          // with a vanguard ability: per card of the bot's own deck that asks for its name (vc-name, name filters)
  sentinel: -5,                              // never ride a sentinel
  trigger: -3,                               // never ride a trigger
};

export const STRIDE = {
  usableAbility: 1,                          // per ability of the G unit usable after striding (GB and cost met)
  perGb: 0.5,                                // ... plus this per GB level the ability asks for (the highest GB the board allows first)
  critical: 1,                               // a Critical step that can come true (worth more than calling one more unit)
  full: 3,                                   // every ability usable and every if= on its steps can come true now
  copy: 0.1,                                 // per face-down copy left (ties)
};

// ---------- Calling from hand (policy.ts callScore) ----------
// Pressure = 5000 Shield the opponent must use to stop a column (or take the hit instead), against the vanguard now and next turn
export const CALL = {
  perHit: 1,                                 // a column that reaches the opponent's vanguard (an attack that can hit)
  perShield: 0.4,                            // each further 5000 Shield it forces (a stronger attack), up to 2 more
  persist: 2.2,                              // a unit stays for several turns: next turn's pressure counts persist − 1 times
  notBoosterInBack: -1,                      // a unit that can't boost placed in the back row
  boosterInFront: -0.6,                      // a booster placed in the front row
  guardianAbility: -1,                       // per ability that works on the guardian circle (kept in hand to guard with it)
  replacesUnit: -0.35,                       // a unit already on that circle is lost
  dangerShort: 1.6,                          // hand value counts this much more when the hand can't guard next turn's lethal attacks
  dangerDamage4: 1.25,                       // ... or at damage 4 or more
  searchFirst: 5,                            // a unit that searches for a grade 3 with a vanguard ability (its cost payable), while the hand has none
};

// ---------- Abilities and choices (policy.ts) ----------
export const ABILITY = {
  keepCbMargin: 0.4,                         // paying CB below the reserve kept for a G guardian must gain more than this
  millKeep: 8,                               // never pay a mill cost that leaves fewer than this many cards in the deck
};

export const PICK = {
  calledAbility: 0.6,                        // a unit called by an effect: the pressure it adds (CALL weights), plus this per ability that works once called (Counter Charge: twice)
  fieldTrigger: -0.6,                        // ... a trigger unit
  dropNormal: 0.5,                           // a non-trigger normal unit searched to the drop zone (anything else: never)
  dropForCondition: 2,                       // ... plus this when it counts toward an unmet if= of a later step of the same ability
  searchNewGrade: 1,                         // a card searched to hand of a grade not yet in hand
  searchRideScore: 0.2,                      // ... plus its ride score times this
};

// Who gets Power / Critical / Shield from an effect (policy.ts statTargetValue)
export const STAT_TARGET = {
  defendingAttacked: 3, defendingVanguard: 1,
  vanguard: 2.5, frontRow: 2, booster: 1.5, other: 0.2,
};

// Where a unit called by an effect goes (policy.ts pickCircle); a circle scoring at or below `skipBelow` is not used
export const CIRCLE = {
  boosterBehindVanguard: 3, boosterBehindRearGuard: 2.5, boosterEmptyColumn: 1.5, boosterFront: 0.5,
  attackerFront: 3, attackerBack: 0.2,
  replaceLeaving: -0.4,                      // the circle holds a unit leaving this turn
  replaceUnit: -1, replaceUnitValue: -2,     // the circle holds a unit: this, plus its unit value times this
  skipBelow: -0.5,
};

// Order of abilities waiting to resolve (policy.ts priority): higher first
export const QUEUE = { chargesResource: 3, mandatory: 1, paysCounterBlast: -1 };
