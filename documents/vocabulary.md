# Standard ability codes

Shared codes for writing card abilities the same way no matter how the card's translation words them. The card's real text stays in the card file's `text` field; the codes here are what the engine runs and what combo search matches on.

Sections 1–8 are generated from the engine's vocabulary registry (`src/engine/vocab/`), so they always match what the engine runs. To support a new card text, add the code to the registry with its forms and meaning, then run `npm run vocab-doc`. `npm run check-cards` lists the codes in card files the engine doesn't know yet.

## Format

```
code(main value, parameter=value)
```

| Common value | Meaning |
|---|---|
| `self` | This card |
| `other-own` | Another of our units |
| `own-VC` | Our vanguard |
| `opp` | The opponent |
| `VC` / `RC` / `GC` | Circles on the board |
| `hand` / `drop` / `deck` / `soul` / `damage` / `G` | Hand / drop zone / deck / soul / damage zone / G zone |
| `n` | A count; use `≤` when the card says "up to" |

---

<!-- generated from src/engine/vocab: npm run vocab-doc -->

## 1. Timing (events that trigger AUTO abilities)

| Code | Meaning | Cards |
|---|---|---|
| `enter(RC, self)`<br>`enter(VC, self)`<br>`enter(VC/RC, self)`<br>`enter(GC, self)`<br>`enter(RC, self, from=hand)`<br>`enter(RC, other-own, from=drop)`<br>`enter(RC, own, from=drop)`<br>`enter(RC, other-own, from=drop, filter=…)`<br>`enter(VC, own, filter=…)`<br>`enter(VC, opp, filter=…)`<br>`enter(RC, self, by=name("…"))` | A card is placed on a circle (VC/RC: either; from= where it came from) | Ractome, Dizmel, Gyze, Agleam, Scryew, Colburn, Madew, Twitterun, Pokkur, Rollock, Bobo, Juge, Sunny, Pichan, Tear, Zarzan, Bikkun, Barigiran, Inanna, Iris, Urth, Eir, Laurier, Hemera, Freyja, Flap Angel, Jotun, Bragi, Angelica, Oriana, Negronora, Negromode, Deep Corpse Dragon, Jumble Dragon, Obadiah, Negrolily, Goauche, Immortal Galleon, Bale the Ghostie, Arman, Chappie the Ghostie, Dancing Cutlass, Dianne, Cemetery Dragon, Corrupt Dragon, Ghoul Dragon, Fabian the Ghostie, Fatal Shade, Freddy the Ghostie, Demetria, Gast Dragon, Supreme Solger, Guile Shade, Gust Jinn, Gianmario, Headstart Zombie, Hesketh the Ghostie, Cocytus, Jackie the Ghostie, King Serpent, Madness Franky, Maltreat Shade, Nightstorm, Rambling Shade, Reef Banshee, Ripple Banshee, Sea Rumble Banshee, Sea Strolling Banshee, Seawall Banshee, Nightspinel, Styx, Plegeton, Nightalert, Skeleton Assault Soldier, Skeleton Cannoneer, Skeleton Marauder, Skeleton Swordsman, Skeleton Underling Pirate, Blackgick, Stormride Ghost Ship, Swordmaster Mimic, Tommy the Ghostie Brothers, Grenache, Nightrose, Waterspout Djinn, Negrolazy, Negromarl, Negrorook, Raisruler, Zombie Whale of the Ocean Depths, Hades Steersman, Mick the Ghostie and Family, Performing Zombie, Screaming Banshee, Megiddo, Ultima |
| `move(self, from=hand, to=drop)`<br>`move(own, from=deck, to=drop)`<br>`move(opp, from=RC, to=drop)`<br>`move(own, to=bind, filter=…)`<br>`move(own, from=deck, to=hand, by=draw)`<br>`move(own, to=hand, by=drive-check)`<br>`move(own, to=damage, by=damage-check)`<br>`move(own, from=damage, to=drop, by=heal)` | A card moves between zones (who: self / own / other-own / opp; from= and to= a zone: hand, deck, drop, soul, damage, bind, G, VC, RC, GC; by= retire, hollow, draw, drive-check, damage-check, or heal) | Carl the Ghostie, Fabian the Ghostie, Rampage Shade |
| `stride(own)`<br>`stride(own, filter=name("…"))` | We stride a G unit (filter on its original card name) | Angelica, Verthandi, Dianne, Nightrose |
| `attack-hit(self)`<br>`attack-hit(self, target=VC)`<br>`attack-hit(own, filter=…, target=VC)`<br>`attack-hit(boosted, target=VC)` | An attack hits: this unit's (self), our unit's matching filter= (own), or the unit this card boosted (boosted); target= VC or RC | Merindol, Valancher, Bwah, Verthandi, Bandit Rum, Thanatos, Ghoul Dragon, Guile Shade, Gianmario, John the Ghostie, King Seahorse, Silver, Nightjasper, Pietro |
| `to-soul(own)` | A card is put into our soul (once per card) | Verthandi |
| `turn-end` | The end of the turn | Mistof, Dreaming Dragon |
| `ridden-upon(self)`<br>`ridden-upon(self, by=filter)`<br>`ridden-upon(self, by=same-clan)` | This vanguard is ridden upon (by= the card that rides it; same-clan: a card of this card's clan, as Forerunner needs) | Neon Gyze, Daylight Angel, Captain Nightkid, Dianne, Pinot Gris, Forbidden Space Banshee, Guiding Zombie, Guile Shade, Nightmist, Matt the Ghostie, Peter the Ghostie, Gina, Nightrunner, Styx, Skeleton Assault Troops Captain, Grenache |
| `attack(self)`<br>`attack(self, target=VC)`<br>`attack(own-VC)`<br>`attack(own-VC, filter=…)` | This unit (or our vanguard, filter= which) attacks | Atmos, Blizza, Minerva, Freyja, Genil, Nightrose, Bartholomew, Bone Dragon, Malefic Dragon, Skull Dragon, Fabian the Ghostie, Gast Dragon, Greed Shade, Greedy Mimic, Cocytus, Jackie the Ghostie, Maltreat Shade, Nightstorm, Colombard, Rambling Shade, Ruin Shade, Nightjasper, Prisoner Dragon, Slash Shade, Nightalert, Skeleton Underling Pirate, Undead Knight of the Cursing Spear, Undead Pirate of the Cursed Rifle, Undead Pirate of the Frigid Night, Negrobolt, Negrorook, Pinot Noir, Zombie Whale of the Ocean Depths, Rampage Shade, Wild Seas Banshee |
| `drive-check(self, filter=…)` | This vanguard's drive check reveals a card (filter= which) | Cycloned, Barbaros |
| `attacked(own-VC)` | Our vanguard is attacked | Peaker, Quincy the Ghostie |
| `boost(self)`<br>`boost(self, target=VC)`<br>`boost(self, target=VC, filter=…)`<br>`boost(self, filter=…)` | This unit boosts (target= VC or RC: the boosted unit's circle; filter= on the boosted unit) | Cleaving Shade, Dragon Spirit, Evil Shade, Sultana |
| `boosted(self)`<br>`boosted(self, by=filter)` | This unit is boosted (by= on the boosting unit) | God-eating Zombie Shark, Stormride Ghost Ship |
| `battle-end(self, did=attack)`<br>`battle-end(self, did=attack-VC)`<br>`battle-end(self, did=boost-RC)` | The end of a battle in which this unit attacked (a vanguard) or boosted a rear-guard | Negrosonger, Nightzeolla, Bad Bounty, Nightstorm, Negrobone, Megiddo |
| `to-drop(self, from=soul)`<br>`to-drop(self, from=RC, by=hollow)`<br>`to-drop(own, from=RC)`<br>`to-drop(own, from=RC, filter=…)`<br>`to-drop(self, from=RC, by=own-effect-or-cost)` | A card is put into the drop zone (from=, by= how; own-effect-or-cost: by an effect or cost of its owner's card, Hollow included) | Norn, Jotun, Genil, Achlis, Bale the Ghostie, Fatal Shade, Dee, Maltreat Shade, Sea Rumble Banshee, Skeleton Assault Soldier, Grenache, Nightrose, Negrolazy, Cody the Ghostie, Screaming Banshee |
| `retired(self, from=RC)`<br>`retired(own)` | A unit is retired (by an effect, a cost, the rules, or Hollow) | Demetria, Seawall Banshee, Mick the Ghostie and Family |
| `discarded(self, from=hand, as=g-guardian-cost)`<br>`discarded(self, from=hand, as=g-guardian-cost, by=name("…"))`<br>`discarded(self)` | This card is discarded from hand (as= for which cost; by= the card whose cost it pays, e.g. the G guardian being called) | Eir, Bernard the Ghostie, Dewey the Ghostie |
| `legion(self)`<br>`legion(own-VC)` | This unit Legions (self), or our vanguard Legions (own-VC) | Pinot Gris, Pinot Blanc, Pinot Noir |
| `shuffle(opp, by=own-effect)` | The opponent (opp) or we (own) shuffle the deck by an effect of their own card | Bluroon |
| `removed-for-g-assist(self)` | This card is removed from the hand by the G assist step | Sunny |
| `phase-start(turn, own)`<br>`phase-start(ride, own)`<br>`phase-start(main, own)`<br>`phase-start(battle)` | Our turn (its beginning) / ride / main / battle phase starts | Gyze, Nightrose, Basskirk, Nightrunner, Plegeton, Skeleton Colossus, Skeleton Demon World Knight |
| `step(guard, own-attacked)` | Used in this step by the rules (STRIDE, G GUARDIAN); as an AUTO, step(guard, own-attacked): the guard step of a battle in which our unit is attacked begins | Ractome, Sebreeze, Dizmel, Merindol, Magum, Agleam, Scryew, Atmos, Colburn, Madew, Blizza, Valancher, Cycloned, Neon Gyze, Inanna, Iris, Urth, Eir, Minerva, Laurier, Maread, Oriana, Negrosonger, Negronora, Negromode, Deep Corpse Dragon, Jumble Dragon, Big Obadiah, Obadiah, Negrolily, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Bandit Rum, Blueheart, Nightzeolla, Goauche, Immortal Galleon, Bad Bounty, Skeleton Assault Soldier, Megiddo, Ultima |

## 2. Conditions

Used in `cond` and in `if=`. A term is a named condition below, or a counter (section 3) compared with a number: `souled≥2`, `drop-count≤5`, `opp-vc-grade=2`. Terms joined with `&` must all hold. An unknown condition never holds.

| Code | Meaning | Cards |
|---|---|---|
| `GB(#)` | Generation Break n or more | Connell, Bobo, Peaker, Hyakko, Gororo, Inanna, Minerva, Laurier, Freyja, Jotun, Genil, Bragi, Dreaming Dragon, Negronora, Nightrose, Dragut, Immortal Galleon, Bale the Ghostie, Dianne, Cemetery Dragon, Bone Dragon, Fabian the Ghostie, Fatal Shade, Dee, Forbidden Space Banshee, Gast Dragon, Supreme Solger, Guile Shade, Gianmario, Headstart Zombie, Jackie the Ghostie, Sultana, Madness Franky, Maltreat Shade, Nightstorm, Colombard, Quincy the Ghostie, Rambling Shade, Sea Rumble Banshee, Seawall Banshee, Skeleton Cannoneer, Skeleton Marauder, Skeleton Underling Pirate, Blackgick, Swordmaster Mimic, Undead Knight of the Cursing Spear, Grenache, Negrolazy, Negrobone, Negrorook, Zombie Whale of the Ocean Depths, Mick the Ghostie and Family, Screaming Banshee, Wild Seas Banshee |
| `LB(#)` | Limit Break: n or more cards in our damage zone (or lb-always for our vanguard; lb-change lowers n for one vanguard ability) | Nightzeolla, Nightsnow, Cocytus "Яeverse", Cocytus, Nightmist |
| `1/turn` | Once per turn | Merindol, Valancher, Mowark, Doxic, Inanna, Minerva, Verthandi, Maread, Big Obadiah, Cocytus Negative, Nightmist, Dragut, Blueheart, Nightrose, Hesketh the Ghostie, Nightsnow, Blackgick |
| `hand>opp-hand` | We have more cards in hand than the opponent | Greed Shade |
| `hand<opp-hand` | We have fewer cards in hand than the opponent | Undead Pirate of the Frigid Night |
| `own-non-clan(Granblue)` | We have a vanguard or rear-guard not of this clan | Deadly Swordmaster |
| `middle-column-other-unit` | We have another unit in the middle column (on the back center RC) | Negrobolt |
| `not-self-hollowed` | This unit is not hollowed | Headstart Zombie |
| `battle-phase` | During a battle phase (either player's) | Bale the Ghostie |
| `own-turn` | During our turn | Cycloned, Air Elemental Fwarlun, Pichan, Jotun, Genil, Verthandi, Dreaming Dragon, Captain Nightmist, Clemmie the Ghostie, Dianne, Nightmist, Barbaros, Nightrose |
| `opp-turn` | During the opponent's turn | Bufoo |
| `opp-vc-attacking` | During a battle in which the opponent's vanguard attacked | Colburn, Juge |
| `self-faceup` | This card is face up (e.g. in the G zone) | Cycloned |
| `self-hollowed` | This card is hollowed | Dianne, Fabian the Ghostie, Fatal Shade, Gast Dragon, Supreme Solger, Guile Shade, Gianmario, Headstart Zombie, Jackie the Ghostie, Madness Franky, Maltreat Shade, Nightstorm, Rambling Shade, Sea Rumble Banshee, Seawall Banshee, Skeleton Assault Soldier, Skeleton Cannoneer, Skeleton Marauder, Skeleton Underling Pirate, Swordmaster Mimic, Grenache, Nightrose, Negrolazy, Negrorook, Zombie Whale of the Ocean Depths, Mick the Ghostie and Family, Screaming Banshee |
| `vc-name("…")` | Our vanguard (or its heart) has this word in its name | Freyja, Norn, Jotun, Bragi, Achlis, Bandit Rum, Bale the Ghostie, Fatal Shade, Maltreat Shade, Quincy the Ghostie, Seawall Banshee, Nightrunner, Nightjasper, Prisoner Dragon, Nightcrow, Slash Shade, Styx, Plegeton, Nightalert, Negrolazy, Negrobone, Raisruler, Rampage Shade |
| `heart-name("…")` | Our heart card has this word in its name | Urth, Cocytus Negative, Nightmist |
| `vc-clan("…")` | Our vanguard is of this clan | Captain Nightmist, Dancing Cutlass, Deadly Nightmare, Deadly Spirit, Deadly Swordmaster, Thanatos, Corrupt Dragon, Malefic Dragon, Skull Dragon, Nightstorm, Peter the Ghostie, Ruin Shade, Samurai Spirit, Sea Strolling Banshee, Skeleton Swordsman, Pietro, Negromarl, Rough Seas Banshee |
| `souled-name("…")` | This ability put a card with this word in its name into the soul | Daylight Angel |
| `name-in-drop("…")` | A card with this word in its name is in our drop zone | Captain Nightmist, Waterspout Djinn |
| `self-legion` | This unit is our vanguard and is Legion | Negrobolt |
| `vc-legion` | Our vanguard is Legion | Cleaving Shade |
| `self-boosted` | This unit is attacking and is boosted | Colombard |
| `rode` | This ability rode a card | Mowark, Skeleton Colossus, Skeleton Demon World Knight |
| `called-has-hollow` | A card this ability called has Hollow | Nightrose |
| `opp-no-ride-last-turn` | No unit was ridden on the opponent's VC during their preceding turn | Sebreeze, Twitterun |
| `while(stride-cost)` | Only while doing this (CONT): stride-cost = paying the stride cost | Gororo, Flap Angel, Tommy the Ghostie Brothers, Chad the Ghostie |

## 3. Counters

Numbers a code can read: in a comparison (`G-faceup≥1`), as an amount (`n≤G-faceup+1`, `n=count-in-drop(…)`), or for "for each" (`+3000 per souled`, `+1000 per 2 drop` = one for every 2, `per=returned`). The tags souled, called, returned, charged, stood, and milled count what this ability's earlier steps did.

| Code | Meaning |
|---|---|
| `GB` | Generation Break: face-up G units on VC and in the G zone |
| `vc-grade` | Our vanguard's grade |
| `opp-vc-grade` | The opponent's vanguard's grade |
| `G-faceup`<br>`G-faceup(filter)` | Face-up cards in our G zone |
| `drop` | Cards in our drop zone |
| `drop-count` | Cards in our drop zone |
| `soul` | Cards in our soul |
| `attack-count` | This turn's battle number (the battle being started counts) |
| `hand` | Cards in our hand |
| `damage` | Cards in our damage zone |
| `count-in-drop(filter)` | Cards in our drop zone matching the filter |
| `rc-count` | Our rear-guards |
| `opp-rc-count` | The opponent's rear-guards |
| `called-power` | The original Power of the units this ability called, added up |
| `count-rc(filter)` | Our rear-guards matching the filter (not-self: other than this unit) |
| `opp-hand` | Cards in the opponent's hand |
| `heart-power` | Our heart card's printed Power (0 without a heart) |
| `vc-power` | Our vanguard's Power now |
| `G-count`<br>`G-count(filter)` | Cards in our G zone, face up or face down |
| `count-units(filter)` | Our units (vanguard and rear-guards) matching the filter |
| `damaged-this-turn` | Cards put into our damage zone this turn |
| `opp-vc-attacks` | Times the opponent's vanguard attacked this turn (0 during our turn) |
| `opp-vc-power` | The Power of the opponent's vanguard (e.g. our attack's battle opponent) |
| `count-in-soul(filter)` | Cards in our soul matching the filter |
| `souled`<br>`souled(filter)` | Cards this ability put into the soul |
| `called`<br>`called(filter)` | Cards this ability called |
| `returned`<br>`returned(filter)` | Cards this ability returned to the deck |
| `charged`<br>`charged(filter)` | Cards this ability soul charged |
| `soul-charged(filter)` | Cards this ability soul charged |
| `stood`<br>`stood(filter)` | Units this ability stood |
| `milled`<br>`milled(filter)` | Cards this ability put into the drop zone from the deck |
| `dropped`<br>`dropped(filter)` | Cards this ability put into the drop zone from the soul (soul-to-drop) |
| `self-power` | This unit's Power now (power(+self-power, self): double it) |
| `hollowed` | Our hollowed units |
| `hollow-milled` | Cards with Hollow this ability put into the drop zone from the deck |

## 4. Costs

Codes that can be paid as a cost (the engine checks whether they can be paid before offering the ability).

| Code | Meaning | Cards |
|---|---|---|
| `CB(#)`<br>`CB(#, filter=name("…"))` | Counter Blast: turn face-up damage face down (filter= which ones) | Sebreeze, Atmos, Blizza, Valancher, Mowark, Pichan, Barigiran, Inanna, Urth, Freyja, Daylight Angel, Angelica, Maread, Oriana, Negrosonger, Big Obadiah, Negrolily, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Blueheart, Nightzeolla, Goauche, Bad Bounty, Captain Nightkid, Captain Nightmist, Carl the Ghostie, Child Frank, Thanatos, Dianne, Bone Dragon, Skull Dragon, Fabian the Ghostie, Dee, Forbidden Space Banshee, Gast Dragon, Guile Shade, Hesketh the Ghostie, Nightsnow, Cocytus, Basskirk, Madness Franky, Nightstorm, Monster Frank, Peter the Ghostie, Pinot Blanc, Colombard, Quincy the Ghostie, Reef Banshee, Samurai Spirit, Sea Rumble Banshee, Prisoner Dragon, Slash Shade, Plegeton, Nightalert, Skeleton Assault Troops Captain, Skeleton Cannoneer, Skeleton Marauder, Blackgick, Undead Knight of the Cursing Spear, Negrolazy, Negrobone, Negromarl, Negrobolt, Raisruler, Cody the Ghostie, Megiddo, Ultima |
| `SB(#)`<br>`SB(#, filter=name("…"))` | Soul Blast: put cards from the soul into the drop zone (filter= which ones; the player picks when more could pay and they aren't all the same card) | Pokkur, Tear, Zarzan, Barigiran, Urth, Minerva, Verthandi, Negronora, Negromode, Goauche, Dancing Cutlass, Deadly Nightmare, Deadly Spirit, Dragon Spirit, Fatal Shade, Demetria, Guile Shade, Nightsnow, Basskirk, Nightstorm, Sea Strolling Banshee, Seawall Banshee, Blackgick, Nightrose, Negrolazy |
| `RC-SB(#)` | RC Soul Blast: put cards from the soul of this rear-guard into the drop zone | - |
| `flip-G-up(#, filter=same-name)`<br>`flip-G-up(#, filter=G-GUARDIAN)` | Turn a face-down card in our G zone face up | Merindol, Blizza, Inanna, Urth, Minerva, Laurier, Maread, Negrosonger, Negronora, Big Obadiah, Nightrose, Bandit Rum, Goauche |
| `bind-own(#, filter=…)` | Bind chosen rear-guards of ours face up (a cost) | Hyakko |
| `remove-self` | Remove this unit from the game (a cost) | Honoly |
| `bind(self)`<br>`bind(self + 1 heal-trigger from drop)` | Bind cards face up (this card, and another Heal trigger from the drop zone) | Jotun, Eir, Skeleton Assault Soldier, Dewey the Ghostie, Screaming Banshee |
| `mill(#)`<br>`mill(≤#)` | Put cards from the top of the deck into the drop zone (≤n: the player chooses up to n) | Deep Corpse Dragon, Jumble Dragon, Cocytus Negative, Evil Shade, Gast Dragon, Supreme Solger, Guiding Zombie, Headstart Zombie, Hesketh the Ghostie, Cocytus "Яeverse", Matt the Ghostie, Peter the Ghostie, Rambling Shade, Ruin Shade, Nightrunner, Nightjasper, Nightrose, Raistutor, Pinot Noir |
| `discard(#)`<br>`discard(#, filter=heal)`<br>`discard(n, grade-sum≥3)` | Discard cards from hand (filter= which ones) | Ractome, Sebreeze, Dizmel, Merindol, Magum, Agleam, Scryew, Atmos, Colburn, Madew, Blizza, Valancher, Cycloned, Sunny, Neon Gyze, Inanna, Iris, Urth, Eir, Minerva, Laurier, Flap Angel, Jotun, Maread, Oriana, Negrosonger, Negronora, Negromode, Deep Corpse Dragon, Jumble Dragon, Big Obadiah, Obadiah, Negrolily, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Bandit Rum, Blueheart, Nightzeolla, Goauche, Immortal Galleon, Bad Bounty, Dee, Freddy the Ghostie, Gust Jinn, King Seahorse, Gina, Seawall Banshee, Nightspinel, Skeleton Colossus, Skeleton Demon World Knight, Tommy the Ghostie Brothers, Undead Pirate of the Cursed Rifle, Waterspout Djinn, Bernard the Ghostie, Megiddo, Ultima |
| `reveal(#, filter=…)` | Reveal cards from hand (they stay in hand) | Flap Angel, Tommy the Ghostie Brothers |
| `soul-in(self)` | Put this unit into the soul (usually a cost) | Daylight Angel, Kukurihime, Captain Nightkid, Pinot Gris, Forbidden Space Banshee, Guiding Zombie, Guile Shade, Matt the Ghostie, Peter the Ghostie, Gina, Styx, Skeleton Assault Troops Captain, Graham the Ghostie, Howard the Ghostie, Rampage Shade, Rough Seas Banshee, Wild Seas Banshee |
| `to-deck-bottom(self)` | Put this card on the bottom of the deck (usually a cost, from the drop zone) | Bale the Ghostie, Fatal Shade, Maltreat Shade |
| `drop-to-deck-bottom(#, filter=…)` | Put chosen drop zone cards on the bottom of the deck (a cost) | Seawall Banshee |
| `retire-own(#)`<br>`retire-own(#, filter=…)` | Retire our own rear-guards (usually a cost) | Negrolily, Captain Nightmist, Deadly Nightmare, Deadly Spirit, Deadly Swordmaster, Skull Dragon, Gast Dragon, Nightsnow, Barbaros, Samurai Spirit, Sea Rumble Banshee, Prisoner Dragon, Nightcrow, Slash Shade, Negrobolt, Pinot Noir |
| `retire-self` | Retire this unit (a cost) | Bwah, Thanatos, Quincy the Ghostie |
| `rc-to-deck-bottom(#, filter=…)` | Put chosen rear-guards of ours on the bottom of the deck (a cost) | Quincy the Ghostie |
| `rc-to-soul(#, filter=…)` | Put chosen rear-guards of ours into the soul (a cost) | Mike the Shipwright, Spirit Exceed |
| `rest-own(#)`<br>`rest-own(#, filter=…)` | [Rest] our standing rear-guards (a cost; filter= which ones) | Guile Shade, Madness Franky, Skeleton Marauder |
| `lock-own(#, filter=…)` | Lock our rear-guards (a cost): face down, not a unit, unlocked at the end of our turn | Cocytus "Яeverse" |
| `rest-self` | [Rest] this unit (a cost) | Twitterun, Raistutor |

## 5. Effects

| Code | Meaning | Cards |
|---|---|---|
| `CC(#)` | Counter Charge: turn face-down damage face up (the player picks which when there are more) | Bobo, Tear, Eir, Bale the Ghostie, Gianmario, King Serpent, Maltreat Shade, Matt the Ghostie, Sea Rumble Banshee, Nightjasper, Pietro, Grenache, Waterspout Djinn, Negrolazy, Dewey the Ghostie |
| `damage-facedown(#)` | Turn face-up damage face down (not as a cost) | - |
| `SC(#)` | Soul Charge: put cards from the top of the deck into the soul | Bobo, Inanna, Eir, Gianmario, King Serpent, Basskirk, Matt the Ghostie, Nightjasper, Negrolazy, Dewey the Ghostie |
| `RC-SC(#)` | RC Soul Charge: put cards from the top of the deck into the soul of this rear-guard | - |
| `flip-G-up-effect(≤#, filter=…)` | Turn up to n matching face-down cards in our G zone face up (an effect) | Mowark, Zarzan |
| `bind-G(n≤#, filter=…)` | Bind up to n matching cards from our G zone face up | - |
| `G-to-drop(self)` | Put this card from the G zone into the drop zone | Twitterun |
| `to-G(self)` | Put this card into our G zone face up | Neon Gyze |
| `draw(#)`<br>`draw(≤#)`<br>`draw(#, who=all)` | Draw cards (≤n: the player chooses up to n; who=all: every player draws, we first) | Ractome, Agleam, Valancher, Twitterun, Sunny, Zarzan, Freyja, Daylight Angel, Angelica, Dreaming Dragon, Kukurihime, Dragut, Dancing Cutlass, Dee, King Seahorse, Peter the Ghostie, Gina, Silver, Sea Strolling Banshee, Nightalert, Skeleton Cannoneer, Bernard the Ghostie, Rampage Shade, Rough Seas Banshee, Screaming Banshee, Wild Seas Banshee |
| `search(deck→hand, n≤#, filter=…)`<br>`search(deck→drop, n≤#, filter=…)`<br>`search(deck→hand, n≤#, filter=…, look=top-#)`<br>`search(deck→drop, n≤#, filter=…, look=top-#)`<br>`search(deck→drop, n≤#, look=top-#)`<br>`search(deck→hand, n≤#, filter=…, shuffle=later)` | Search the deck (or its top n, look=top-n) for cards, put them into hand or the drop zone, then shuffle (shuffle=later: a later shuffle(deck) step does it, when the card does something in between) | Bwah, Barigiran, Flap Angel, Negrosonger, Big Obadiah, Obadiah, Captain Nightkid, Chappie the Ghostie, Forbidden Space Banshee, Headstart Zombie, Nightstorm, Skeleton Assault Troops Captain, Tommy the Ghostie Brothers, Performing Zombie |
| `look(#, hand=1, soul=1, rest=drop)`<br>`look(#, soul=n≤1, rest=drop)`<br>`look(#, hand=1, soul=1)`<br>`look(#, reveal, soul=n≤1, rest=drop)` | Look at (or reveal) the top cards of the deck: some to hand, some to the soul, the rest to the drop zone | Daylight Angel, Angelica, Verthandi |
| `to-soul(drop, n≤#, filter=…)`<br>`to-soul(drop, n=#, filter=…)`<br>`to-soul(drop, all, filter=…)`<br>`to-soul(self)` | Put cards from the drop zone (or this unit) into the soul (filter different-grades = all chosen differ in grade) | Iris, Urth, Eir, Hemera, Freyja, Genil, Bragi, Angelica |
| `to-deck(drop, all)`<br>`to-deck(drop+soul, n=#..#, filter=…)` | Return cards to the deck (filter same-grade = all chosen share a grade) | Laurier, Dreaming Dragon |
| `to-deck-top(self)` | Put this unit on the top of the deck | Dreaming Dragon |
| `return-to-deck(self)` | Shuffle this card from the drop zone into the deck | Mick the Ghostie and Family |
| `to-hand(drop, n≤#, filter=…)`<br>`to-hand(drop, n=#, filter=…)`<br>`to-hand(self)` | Return cards from the drop zone (or this card) to hand (n= choose exactly that many when there are) | Madew, Valancher, Jotun, John the Ghostie, Seawall Banshee |
| `shuffle(deck)` | Shuffle the deck | Laurier, Flap Angel, Dreaming Dragon |
| `soul-to-drop(n≤#)` | Put up to n chosen soul cards into the drop zone (an effect; counter dropped) | Goauche |
| `look-top(1, top-or-bottom)` | Look at the top card of the deck and put it on the top or the bottom | Gina |
| `reveal-until(filter, hand=n≤# & filter, rest=drop)` | Reveal cards from the top of the deck until one matches; choose some for hand (hand= how many and which), the rest go to the drop zone | Demetria |
| `search-call(deck, n=#, call=#, to=different, rest=deck-top)` | Search the deck for n cards, shuffle, call some of them to separate RC (call=), put the rest on top of the deck in any order | Ultima |
| `cant-be-chosen(self, by=opp)`<br>`cant-be-chosen(chosen, by=opp, until=turn-end)` | The unit can't be chosen by the effects of the opponent's cards (like Resist) | Dizmel, Peaker |
| `lose-all-abilities(opp-same-column, until=turn-end)` | The units lose all their abilities and can't gain new ones until the end of the turn | Pichan |
| `unlock(own, n=#)` | Choose our locked cards and unlock them | Pokkur |
| `stride-from-G-faceup(name("…"))` | STRIDE a face-up G unit with this name from our G zone on VC | Barigiran |
| `hand-keep(both, #)` | Each player keeps that many cards of their choice in hand and discards the rest | Mistof |
| `damage-check-bind-self(self)` | We may bind this unit instead of a damage check (CONT, read by the rules before each damage check) | Bufoo |
| `call(drop→RC, n≤#, filter=…)`<br>`call(hand→RC, n≤#, filter=…)`<br>`call(bind→RC, n=#, filter=…, to=different)`<br>`call(drop→RC, n≤#, to=different-rows)`<br>`call(drop→RC, n≤#, to=different-occupied)`<br>`call(deck→GC, n=#, rest)`<br>`call(hand+drop→RC, n≤#, filter=…, to=empty)`<br>`call(drop→RC, n=#, filter=that-card)`<br>`call(drop→RC, n≤#, to=different)`<br>`call(drop→RC, n≤#, filter=…, to=same-column)`<br>`call(drop→RC, n≤#, filter=…, to=not-self)`<br>`call(drop→GC, n≤#, filter=different-grades)`<br>`call(self→RC)`<br>`call(self→RC, to=empty)`<br>`call(self→RC, to=same-column)`<br>`call(self→GC)`<br>`call(G→GC, self)` | Call cards from hand / drop / bind to rear-guard circles (to= empty / different / different-rows / different-occupied (circles with a unit) / not-self / same-column) or to the guardian circle; self = this card from the soul or the drop zone; deck→GC = the top cards of the deck | Ractome, Dizmel, Gyze, Agleam, Scryew, Colburn, Zarzan, Iris, Eir, Laurier, Daylight Angel, Maread, Oriana, Negrosonger, Negronora, Negromode, Deep Corpse Dragon, Jumble Dragon, Big Obadiah, Obadiah, Negrolily, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Bandit Rum, Blueheart, Goauche, Immortal Galleon, Captain Nightkid, Captain Nightmist, Carl the Ghostie, Deadly Nightmare, Deadly Spirit, Thanatos, Dianne, Skull Dragon, Fabian the Ghostie, Fatal Shade, Pinot Gris, Forbidden Space Banshee, Demetria, Gast Dragon, Guiding Zombie, Guile Shade, Nightsnow, Cocytus "Яeverse", Cocytus, Basskirk, Madness Franky, Matt the Ghostie, Nightstorm, Peter the Ghostie, Pinot Blanc, Colombard, Quincy the Ghostie, Reef Banshee, Gina, Barbaros, Samurai Spirit, Sea Rumble Banshee, Nightrunner, Prisoner Dragon, Nightcrow, Slash Shade, Nightspinel, Styx, Plegeton, Skeleton Assault Soldier, Skeleton Assault Troops Captain, Skeleton Marauder, Blackgick, Undead Knight of the Cursing Spear, Grenache, Negrolazy, Negrobone, Negromarl, Negrobolt, Raisruler, Raistutor, Pinot Noir, Cody the Ghostie, Hades Steersman, Megiddo |
| `ride(self)`<br>`ride(self, rest)`<br>`ride(self, stand)`<br>`ride(drop→VC, n≤1, filter=…)`<br>`ride(drop→VC, n≤1, filter=…, rest)`<br>`ride(drop→VC, n≤1, filter=…, stand)`<br>`ride(deck→VC, n≤1, filter=…, stand)` | Ride this card, or a chosen card, from the drop zone or the deck (deck→VC: search it, then shuffle; rest = as [Rest], stand = as [Stand], neither = as the old vanguard was; the old vanguard goes to the soul) | Mowark, Nightzeolla, Bad Bounty, Deadly Swordmaster, Nightsnow, Monster Frank, Plegeton, Skeleton Colossus, Skeleton Demon World Knight, Spirit Exceed |
| `legion(#, name("…"))` | Legion with the named card (ACT of the vanguard; once per turn, the opponent's vanguard grade 3 or greater, return 4 drop zone cards to the deck) | Negrobolt, Pinot Noir |
| `no-normal-ride(if=rode)` | We can't normal ride for the rest of this turn's ride step | Skeleton Colossus, Skeleton Demon World Knight |
| `to-G-faceup(self)` | Put this unit into the G zone face up (a G unit on VC: its heart is the vanguard again; a rear-guard: it leaves the field, e.g. Twitterun) | Twitterun, Nightzeolla, Bad Bounty |
| `retire(target)`<br>`retire(opp-RC, n≤#)`<br>`retire(opp-RC, n=#)`<br>`retire(own, target=boosted)`<br>`retire(own, target=called, at=turn-end)` | Retire units | Nightmist, Immortal Galleon, Dianne, Ghoul Dragon, Skull Dragon, Fabian the Ghostie, Fatal Shade, Gast Dragon, Supreme Solger, Guile Shade, Gianmario, Headstart Zombie, Jackie the Ghostie, Madness Franky, Maltreat Shade, Nightstorm, Rambling Shade, Sea Rumble Banshee, Seawall Banshee, Nightrunner, Styx, Plegeton, Skeleton Assault Soldier, Skeleton Cannoneer, Skeleton Marauder, Skeleton Underling Pirate, Blackgick, Swordmaster Mimic, Grenache, Nightrose, Negrolazy, Negrobone, Negrorook, Raisruler, Raistutor, Zombie Whale of the Ocean Depths, Mick the Ghostie and Family, Screaming Banshee |
| `lose-ability(self, until=turn-end)`<br>`lose-ability(self, Restraint, until=turn-end)` | This unit loses this ability (or a keyword) until the end of the turn | Demetria, Stormride Ghost Ship |
| `opp-retires(opp-RC, n=#)`<br>`opp-retires(opp-RC, n=soul-charged(filter))` | The opponent chooses and retires that many of their own rear-guards | Inanna, Dragut |
| `stand(target)`<br>`stand(own, filter=…)`<br>`stand(own, filter=…, at=battle-end)` | Stand units | Cycloned, Minerva, Hesketh the Ghostie |
| `rest(self)` | [Rest] this unit (an effect, e.g. called as [Rest]) | Hesketh the Ghostie, Nightrunner |
| `swap(self, other-own-RC)` | Switch this rear-guard with another of our rear-guards (may skip) | Megiddo |
| `hollow(self)`<br>`hollow(called)`<br>`hollow(other-own-RC, n≤#, filter=…)` | Hollow: the unit is retired at the end of the turn (the player may choose not to hollow itself; other-own-RC: may choose another rear-guard) | Nightrose, Dianne, Fabian the Ghostie, Fatal Shade, Gast Dragon, Supreme Solger, Guile Shade, Gianmario, Headstart Zombie, Jackie the Ghostie, Madness Franky, Maltreat Shade, Nightstorm, Rambling Shade, Sea Rumble Banshee, Seawall Banshee, Skeleton Assault Soldier, Skeleton Cannoneer, Skeleton Marauder, Skeleton Underling Pirate, Swordmaster Mimic, Grenache, Negrolazy, Negrorook, Zombie Whale of the Ocean Depths, Mick the Ghostie and Family, Screaming Banshee |
| `revelation(self)` | Revelation: look at the top card of the deck, you may put it into the soul; if you do, [Rest] one of your standing rear-guards | Inanna |
| `no-hit(own-attacked, until=battle-end)`<br>`no-hit(own-attacked, filter=…, until=battle-end)`<br>`no-hit(own-VC-attacked, until=battle-end)`<br>`no-hit(own-unit, filter=…, until=battle-end)`<br>`no-hit(own-rear-guard, until=turn-end)` | The chosen unit can't be hit this battle (only the attacked one makes a difference); until=turn-end: for the rest of the turn (remembered as chosen) | Dizmel, Rollock, Juge, Sunny, Bikkun, Jotun, Freddy the Ghostie, Gust Jinn, Seawall Banshee, Waterspout Djinn |
| `power(+#, target, until=…)`<br>`power(-#, target, until=…)`<br>`power(+#, self, until=turn-end)`<br>`power(+#, own-VC, until=turn-end)`<br>`power(+#, other-own, n≤#, filter=…, until=turn-end)`<br>`power(+#, front-row ≤#, filter=…)`<br>`power(+#, called, until=turn-end)`<br>`power(+# per souled, own-VC & self, until=turn-end)`<br>`power(+# per # drop, self, until=battle-end)`<br>`power(+#, own-units, n=count-in-drop(filter), until=turn-end)`<br>`power(+# per count-in-soul(filter), own-RC)`<br>`power(-#, self)` | Change Power (until= battle-end or turn-end) | Merindol, Atmos, Blizza, Valancher, Cycloned, Bluroon, Air Elemental Fwarlun, Peaker, Inanna, Urth, Minerva, Freyja, Norn, Genil, Bragi, Verthandi, Achlis, Kukurihime, Maread, Negrosonger, Jumble Dragon, Big Obadiah, Cocytus Negative, Bartholomew, Bandit Rum, Nightrose, Goauche, Immortal Galleon, Bale the Ghostie, Arman, Captain Nightmist, Child Frank, Cleaving Shade, Clemmie the Ghostie, Deadly Swordmaster, Corrupt Dragon, Dragon Spirit, Bone Dragon, Malefic Dragon, Skull Dragon, Evil Shade, Fabian the Ghostie, Dee, Gast Dragon, God-eating Zombie Shark, Supreme Solger, Greed Shade, Greedy Mimic, Guile Shade, Gianmario, Hesketh the Ghostie, Nightsnow, Cocytus "Яeverse", Cocytus, Jackie the Ghostie, Basskirk, Nightmist, Sultana, Madness Franky, Maltreat Shade, Nightstorm, Mike the Shipwright, Quincy the Ghostie, Rambling Shade, Ripple Banshee, Gina, Barbaros, Ruin Shade, Sea Rumble Banshee, Prisoner Dragon, Slash Shade, Nightspinel, Nightalert, Skeleton Marauder, Skeleton Underling Pirate, Blackgick, Stormride Ghost Ship, Swordmaster Mimic, Undead Knight of the Cursing Spear, Undead Pirate of the Cursed Rifle, Undead Pirate of the Frigid Night, Negrolazy, Negrobolt, Negrorook, Raisruler, Pinot Noir, Zombie Whale of the Ocean Depths, Graham the Ghostie, Howard the Ghostie, Mick the Ghostie and Family, Rampage Shade, Wild Seas Banshee, Megiddo |
| `shield(+#, target, until=…)`<br>`shield(+#, self, until=battle-end)`<br>`shield(+#, self, per=returned, until=battle-end)` | Change Shield | Scryew, Colburn, Iris, Eir, Laurier, Negromode, Deep Corpse Dragon, Negrolily, Clemmie the Ghostie, Cemetery Dragon, Rambling Shade, Skeleton Swordsman |
| `critical(+#, self)`<br>`critical(+#, target, until=…)`<br>`critical(-#, target, until=…)` | Change Critical | Urth, Oriana, Nightrose |
| `skill(intercept, self)` | The unit gets a skill icon (intercept) | Jackie the Ghostie |
| `drive(+#, self)`<br>`drive(-#, stood, until=turn-end)` | Change drive (how many drive checks a vanguard makes) | Minerva |
| `grade(+#, self)` | Change grade (CONT, e.g. while paying the stride cost; read by the rules, see cont.ts) | Gororo, Flap Angel, Tommy the Ghostie Brothers, Chad the Ghostie |
| `grant(CONT-RC/GC[keyword(Resist)], self, until=turn-end)`<br>`grant(AUTO-RC[turn-end → draw(1)], target, until=turn-end)`<br>`grant(AUTO-RC[attack(own-VC) : soul-in(self) → draw(1)], self, until=turn-end)`<br>`grant(ACT-VC[CB(1) → power(+5000, self)], target, until=turn-end)`<br>`grant(CONT[own-turn & self-hollowed → power(+#, self)], self, until=turn-end)`<br>`grant(AUTO[to-drop(self, from=RC) → bind(self)], self)` | Give units an ability until the end of the turn: AUTO-zone[timing → effect & …] (AUTO-zone[timing : cost & … → effect & …] when the player may pay a cost), ACT-zone[cost & … → effect & …] or CONT[cond & … → effect]; inside a CONT, the unit has it while the CONT's condition holds | Merindol, Bluroon, Urth, Verthandi, Dianne, Ghoul Dragon, Gianmario, Sea Rumble Banshee, Nightjasper, Nightalert, Skeleton Assault Soldier, Negrolazy, Mick the Ghostie and Family, Megiddo |
| `choose(CC(1), SC(1))` | The player chooses one of the effects | Eir, Dewey the Ghostie |
| `stride(self)` | STRIDE this card (the rules do it in the stride step) | Sebreeze, Merindol, Magum, Atmos, Madew, Blizza, Valancher, Cycloned, Inanna, Urth, Minerva, Maread, Negrosonger, Jumble Dragon, Big Obadiah, Obadiah, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Bandit Rum, Blueheart, Nightzeolla, Goauche, Immortal Galleon, Bad Bounty, Megiddo, Ultima |
| `stride-from-G(self)` | STRIDE this card from the G zone onto VC (an ACT used from the G zone) | Sebreeze, Bandit Rum |
| `remove-G-zone(own, at=return-to-G)` | The whole G zone is removed from the game when this G unit returns (ultimate stride rule) | Megiddo, Ultima |
| `attack-hit-always(self)` | This unit's "when its attack hits" abilities activate even if the attack didn't hit (CONT; Bandit Rum) | Bandit Rum |
| `opp-guard-min(#)` | The opponent must call # or more cards from hand to GC at the same time (CONT; Bartholomew) | Bartholomew |
| `decoy(self)` | When the opponent's effects choose our units, they must choose this one as far as possible (read when choosing, selectors.ts) | Connell |
| `legion-cost(drop-to-deck-top(#, filter=grade≥#))` | Every unit's Legion cost becomes: put # matching drop zone cards on top of the deck (read by legion) | Dogetts |
| `must-attack-VC(all-VC)` | Every vanguard must attack, and only the opponent's vanguard, during its battle phase (read by the rules) | Howam |
| `only-zeroth-dragons(own)` | We can ride or call only <Zeroth Dragon> (read by the rules and by ride / call) | Gyze |
| `no-return-to-G(own)` | Our units don't return to the G zone (read when the G unit would return) | Gyze |
| `immune-except(self & guardians)` | Our units can't be affected by anything other than this card and our guardians (read when an effect picks units) | Gyze |
| `no-attack-rear-guards(own)` | Our rear-guards can't be attacked (read by the rules) | Gyze |
| `regard-as-G-unit(self)` | In the G zone this card counts as a G unit (Generation Break counts it face up) | Twitterun |
| `trigger-power-becomes(bind-G(n≤#, filter=race("…")))` | Our trigger effects' Power increase becomes this effect (read when a trigger resolves) | Neon Gyze |
| `bind-stay(filter=…)` | Matching cards in our bind zone can't move to other zones (read when cards are taken from the bind zone) | Neon Gyze |
| `guard-needs-guardian(self)` | This card can't be called to GC while we have no guardian (read by the rules when guarding) | Gororo |
| `remove-other-cards(own, from=circles+soul+G)` | Remove all our other cards on the circles, in the soul and in the G zone (done by the rules in the stride) | Neon Gyze |
| `flip-stride(self, name("…"))` | Flip this card over to the named card and STRIDE it on VC (done by the rules in the stride) | Neon Gyze |
| `attack-tax(CB(#), RC)` | Rear-guards can't attack a vanguard unless the cost is paid (CONT; Honoly) | Honoly |
| `lb-always(own-VC)` | Our vanguard's Limit Break is active at any damage (CONT; Brutal Shade) | Brutal Shade |
| `keyword(Sentinel)`<br>`keyword(Lord)`<br>`keyword(Restraint)`<br>`keyword(Resist)` | A keyword (Sentinel: deck limit and guard rules; Lord: can't attack while we have a unit of another clan; Restraint: can't attack; Resist: the opponent's effects can't choose this unit) | Dizmel, Sunny, Jotun, Freddy the Ghostie, Gust Jinn, Cocytus "Яeverse", Nightmist, Reef Banshee, Seawall Banshee, Stormride Ghost Ship, Waterspout Djinn |
| `lb-change(own-VC, from=#, to=#, while=self-on-field)` | Choose one of our vanguard's Limit Break abilities: its LB number changes while this unit stays on the field (read by LB(n)) | Doxic |
| `cost-zero(own-VC, min-cost=CB(#)+SB(#), until=turn-end)` | Choose one of our vanguard's abilities with at least this cost: this turn its cost becomes 0 until it is next paid | Hyakko |
| `grant-player(opp-attack-tax(CB(#), RC, from=battle-#), until=opp-next-turn-end)`<br>`grant-player(trigger-all-units, until=turn-end)` | We (the player, not a unit) get an effect until the end of the turn or of the opponent's next turn (trigger-all-units: our trigger effects go to all of our units) | Honoly, Ultima |
| `deck-limit(#)` | A deck may have up to n copies of this card instead of 4 (deck building; Mike the Shipwright) | Mike the Shipwright |
| `all-clan(self)` | Counts as every clan for deck building | Ractome, Sebreeze, Dizmel, Merindol, Magum, Agleam, Scryew, Atmos, Colburn, Madew, Blizza, Valancher, Bluroon, Air Elemental Fwarlun, Twitterun, Doxic, Connell, Dogetts, Pokkur, Bobo, Bwah, Juge, Sunny, Tear, Bikkun, Hyakko, Gororo |
| `damage-own-VC(#)` | Deal damage to our own vanguard (a damage check for each, with triggers) | Bobo |
| `damage-opp-VC(#)` | Deal damage to the opponent's vanguard (they damage check for each, with triggers) | Gyze |

In a CONT ability, `power`, `shield`, `critical`, `drive`, and `grade` apply for as long as the condition holds (targets that need no choice only).

## 6. Targets

Which units an effect acts on (the second argument of `power`, `grant`, `retire`, ...). `a & b` joins targets that need no choice; ` ≤n` after a target or an `n≤…` argument sets how many may be chosen.

| Code | Meaning |
|---|---|
| `self` | This card (on a circle or the guardian circle) |
| `own-VC` | Our vanguard |
| `own` | All our units |
| `own-RC` | All our rear-guards |
| `other-own, n≤#` | Our units other than this card (choose) |
| `own-unit` | One of our units (choose) |
| `own-units, n=count-in-drop(filter)` | Our units (choose) |
| `own-rear-guard` | One of our rear-guards (choose) |
| `other-own-RC` | Our rear-guards other than this card (choose) |
| `front-row ≤#` | Units in our front row (choose) |
| `opp-RC, n≤#` | The opponent's rear-guards (choose) |
| `attacker` | The opponent's unit attacking us (during their battle) |
| `own-attacked` | Our unit being attacked |
| `own-VC-attacked` | Our vanguard, if it's being attacked |
| `boosted` | The unit this card boosted (when it boosts, or at the end of that battle) |
| `called` | The units this ability called |
| `chosen` | The units an earlier step of this ability chose |
| `opp-same-column` | The opponent's rear-guards in this unit's column |
| `stood` | The units this ability stood |

## 7. Filters

`filter=a & b`: every term must match. A bare capitalized word is a clan name (`filter=Granblue`). Set rules apply to all chosen cards together.

| Code | Meaning |
|---|---|
| `grade-#` | Grade exactly n |
| `grade≤#` | Grade n or less |
| `grade≥#` | Grade n or more |
| `not-grade-#` | Any grade but n |
| `grade<that-card` | A lower grade than the card the triggering event was about |
| `race("…")` | Of this race, e.g. race("Ghost") |
| `not-self` | Not the ability's own card |
| `name("…")` | Has this word in its card name |
| `not-name("…")` | Doesn't have this word in its card name |
| `same-name` | The same card as the ability's source |
| `same-name-as-VC` | The same card name as our vanguard |
| `not-same-name` | A different card name than the source |
| `normal-unit` | A normal unit (not a trigger or G card) |
| `trigger-unit` | A trigger unit |
| `heal` | A Heal trigger |
| `heal-trigger` | A Heal trigger |
| `not-G` | Not a G card (a unit card of the main deck) |
| `no-abilities` | Has no CONT, ACT or AUTO ability |
| `has-limit-break` | Has a Limit Break (LB) ability |
| `G-GUARDIAN` | A G guardian |
| `has-hollow` | Has the Hollow ability |
| `has-revelation` | Has the Revelation ability |
| `same-grade-as-milled` | The same grade as a card this ability put into the drop zone from the deck |
| `not-milled` | Not a card this ability put into the drop zone from the deck |
| `that-card` | The card the triggering event was about |
| `clan("…")`<br>`Granblue` | Of this clan (a bare capitalized word is a clan name too) |
| `grade-sum≤4` | The chosen cards' grades add up to 4 or less (set rule) |
| `different-names` | All chosen cards have different names (set rule) |
| `different-grades` | All chosen cards have different grades (set rule) |
| `same-grade` | All chosen cards share one grade (set rule) |
| `grade-sum≥3` | The chosen cards' grades add up to 3 or more (set rule) |

## 8. Parameters

| Code | Meaning | Example |
|---|---|---|
| `if=condition` | The step happens only if the condition (section 2) holds when it resolves | `draw(1, if=souled≥1)` |
| `until=` | How long a change lasts: `battle-end` or `turn-end` (the default) | `power(+2000, self, until=battle-end)` |
| `at=` | This step and the ones after it wait for `battle-end` or `turn-end`, keeping what earlier steps did | `stand(own, filter=name("Regalia"), at=battle-end)`, `drive(-3, stood)` |
| `n≤k`, `n=k`, `n=a..b` | How many: up to k, exactly k, a to b (k may be a counter) | `to-soul(drop, n≤3)`, `call(drop→RC, n≤G-faceup+1)` |

<!-- end of generated part -->

---

## 9. Effects that open another card's timing (the core of combo search)

The effect or cost on the left causes the event on the right; cards whose timing matches that event act next.

| Effect / cost / rule | Causes | Cards waiting for this event |
|---|---|---|
| `call(drop→RC)` | `enter(RC, self, from=drop)` and `enter(RC, other-own, from=drop)` | Skeleton Cannoneer, King Serpent, Mick, Nightrose (Starlight) |
| Every `call(…→RC)` and normal calls from hand | `enter(RC, self)` | Negrolazy, Honoly, the Hollow keyword |
| The Hollow keyword (retire at end of turn) | `retired(self, from=RC)`, `to-drop(self, from=RC, by=hollow)`, `to-drop(own, from=RC)` | Mick (granted ability), Grenache, Negrolazy (granted ability), Nightrose (Night Fog) |
| `retire-own` (cost) / `retire(own)` (effect) | `retired(…, from=RC)`, `to-drop(own, from=RC)` | Nightrose (Night Fog), Mick (granted ability) |
| Every STRIDE | `stride(own)`, the G unit's `enter(VC, self)` | Nightrose (Night Fog), Nightrose (Starlight), Obadiah, Immortal Galleon, Megiddo |
| Discarding Dewey for a G GUARDIAN cost | `discarded(self, as=g-guardian-cost)` | Dewey the Ghostie |
| `mill`, `search(deck→drop)`, `discard` costs | More cards in the drop zone, and targets to call from it | Zombie Whale (`drop-count`), Waterspout Djinn (`name-in-drop`), Nightrose (G unit) (counts "Nightrose" in the drop zone), every card with `call(drop→…)` |
| `flip-G-up`, G units returning at end of turn, G guardians returning after a battle | More face-up cards in the G zone, so `GB(n)` comes sooner | Every card with `GB(n)`, ultimate stride (needs 3 or more face up) |

### Example: tracing a combo through the table

1. A hollowed rear-guard is retired at the end of the turn, causing `to-drop(own, from=RC)`.
2. **Nightrose (Night Fog)** (VC, GB2, 1/turn) triggers, pays `mill(3)`, and calls that card back to RC.
3. That call causes `enter(RC, self, from=drop)`. If the card is **Skeleton Cannoneer**, it triggers next (GB1, CB1): retire an opponent's rear-guard, and draw if hollowed.

The `mill(3)` in step 2 also adds drop zone cards for Zombie Whale and Nightrose (G unit).

For the rules-level ordering of this example see [timing-g.md](timing-g.md) (notes 1–2): in the end phase the G unit returns to the G zone before Hollow retires, so Nightrose works even on a turn you strode, and the called-back unit doesn't have to become hollowed.
