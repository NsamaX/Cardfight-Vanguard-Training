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
| `enter(RC, self)`<br>`enter(VC, self)`<br>`enter(VC/RC, self)`<br>`enter(GC, self)`<br>`enter(RC, self, from=hand)`<br>`enter(VC/RC, self, from=hand)`<br>`enter(RC, other-own, from=drop)`<br>`enter(RC, own, from=drop)`<br>`enter(RC, other-own, from=drop, filter=…)`<br>`enter(VC, own, filter=…)`<br>`enter(RC, own, filter=…)`<br>`enter(VC, opp, filter=…)`<br>`enter(RC, opp, from=not-deck)`<br>`enter(RC, self, by=name("…"))` | A card is placed on a circle (VC/RC: either; from= where it came from) | Ractome, Dizmel, Gyze, Agleam, Scryew, Colburn, Madew, Twitterun, Pokkur, Rollock, Bobo, Juge, Sunny, Pichan, Tear, Zarzan, Bikkun, Barigiran, Megiddo, Oriana, Negronora, Negromode, Deep Corpse Dragon, Jumble Dragon, Obadiah, Negrolily, Goauche, Immortal Galleon, Bale the Ghostie, Arman, Chappie the Ghostie, Dancing Cutlass, Dianne, Cemetery Dragon, Corrupt Dragon, Ghoul Dragon, Fabian the Ghostie, Fatal Shade, Freddy the Ghostie, Demetria, Gast Dragon, Supreme Solger, Guile Shade, Gust Jinn, Gianmario, Headstart Zombie, Hesketh the Ghostie, Cocytus, Jackie the Ghostie, King Serpent, Madness Franky, Maltreat Shade, Nightstorm, Rambling Shade, Reef Banshee, Ripple Banshee, Sea Rumble Banshee, Sea Strolling Banshee, Seawall Banshee, Nightspinel, Styx, Plegeton, Nightalert, Skeleton Assault Soldier, Skeleton Cannoneer, Skeleton Marauder, Skeleton Swordsman, Skeleton Underling Pirate, Blackgick, Stormride Ghost Ship, Swordmaster Mimic, Tommy the Ghostie Brothers, Grenache, Nightrose, Waterspout Djinn, Negrolazy, Negromarl, Negrorook, Raisruler, Zombie Whale of the Ocean Depths, Hades Steersman, Mick the Ghostie and Family, Performing Zombie, Screaming Banshee, Ultima, Amaruda Aphross, Ishtar, Inanna, Iris, Tagwoot, Urth, Aanavarta, Hanasatsuki, Jagdanarruga, Eir, Laurier, Cider, Azusa, Kotonoha, Renge, Senri, Shitateruhime, Gjoll, Svalinn, Fenrir, Deemed Angel, Neiros, Detect Angel, Shiny Angel, Felicitate Taro, Flying Lapwing, Hel, Ninnil, Kibitsuhime, Persephone, Ningal, Kushinada, Awanami, Ereshkigal, Hazard Bob, Svava, Joyous Jiro, Hemera, Multitask Angel, Antares, Skoll, Nega-keiopojisis, Pineapple Law, Amaruda, Pure Angel, Freyja, Flap Angel, Bennu, Jotun, Bragi, Angelica, Secret Elsie, Gelgja, Aegis, Tinkling Angel, Star, Cumin, Fennel, Rooibos, Jasmine, Thyme, Anis, Framboise, Tahro, Lot Angel |
| `move(self, from=hand, to=drop)`<br>`move(self, from=GC, to=drop)`<br>`move(own, from=deck, to=drop)`<br>`move(opp, from=RC, to=drop)`<br>`move(own, to=bind, filter=…)`<br>`move(own, from=deck, to=hand, by=draw)`<br>`move(own, to=hand, by=drive-check)`<br>`move(own, to=damage, by=damage-check)`<br>`move(own, from=damage, to=drop, by=heal)` | A card moves between zones (who: self / own / other-own / opp; from= and to= a zone: hand, deck, drop, soul, damage, bind, G, VC, RC, GC; by= retire, hollow, draw, drive-check, damage-check, or heal) | Carl the Ghostie, Fabian the Ghostie, Rampage Shade, Kibitsuhime, Thviti |
| `stride(own)`<br>`stride(own, filter=name("…"))` | We stride a G unit (filter on its original card name) | Dianne, Nightrose, Fenrir, Amaruda, Angelica, Verthandi |
| `attack-hit(self)`<br>`attack-hit(self, target=VC)`<br>`attack-hit(own, filter=…, target=VC)`<br>`attack-hit(boosted, target=VC)`<br>`attack-hit(boosted, target=VC, filter=…, from=RC)` | An attack hits: this unit's (self), our unit's matching filter= (own), or the unit this card boosted (boosted; from=RC: a rear-guard); target= VC or RC | Merindol, Valancher, Bwah, Thanatos, Ghoul Dragon, Guile Shade, Gianmario, John the Ghostie, King Seahorse, Silver, Nightjasper, Pietro, Medusa, Sahohime, Tamayorihime, Tatsutahime, Touka, Callaway, Cluster Hamster, Existence Angel, Hestia, Markab, Pure Angel, Verthandi, Artemis, Hesperis, Cinnamon |
| `to-soul(own)` | A card is put into our soul (once per card) | Azusa, Kotonoha, Verthandi |
| `turn-end` | The end of the turn | Mistof, Skuld, Dreaming Dragon |
| `ridden-upon(self)`<br>`ridden-upon(self, by=filter)`<br>`ridden-upon(self, by=same-clan)` | This vanguard is ridden upon (by= the card that rides it; same-clan: a card of this card's clan, as Forerunner needs) | Neon Gyze, Captain Nightkid, Dianne, Pinot Gris, Forbidden Space Banshee, Guiding Zombie, Guile Shade, Nightmist, Matt the Ghostie, Peter the Ghostie, Gina, Nightrunner, Styx, Skeleton Assault Troops Captain, Grenache, Artemis, Amenohoakari, Tamayorihime, Stevia, Cluster Hamster, Van, Leyding, Nakisawame, Himiko, Daylight Angel, Pray Angel, Angelica, Spectral Sheep, Tinkling Angel, Vivid Rabbit, Metis, Koroha, Cinnamon |
| `attack(self)`<br>`attack(self, target=VC)`<br>`attack(own-VC)`<br>`attack(own-VC, filter=…)` | This unit (or our vanguard, filter= which) attacks | Atmos, Blizza, Nightrose, Bartholomew, Bone Dragon, Malefic Dragon, Skull Dragon, Fabian the Ghostie, Gast Dragon, Greed Shade, Greedy Mimic, Cocytus, Jackie the Ghostie, Maltreat Shade, Nightstorm, Colombard, Rambling Shade, Ruin Shade, Nightjasper, Prisoner Dragon, Slash Shade, Nightalert, Skeleton Underling Pirate, Undead Knight of the Cursing Spear, Undead Pirate of the Cursed Rifle, Undead Pirate of the Frigid Night, Negrobolt, Negrorook, Pinot Noir, Zombie Whale of the Ocean Depths, Rampage Shade, Wild Seas Banshee, Pallas Athena, Marduk, Vanargandr, Demeter, Jagdanarruga, Minerva, Nasturtium, Clove, Angelic Wiseman, Artemis, Kayanarumi, Mizuha, Chicory, Gjoll, Clever Jake, CEO Yggdrasil, Radish, Jupiter, Yuno, La Superba, Procyon, Fenrir, Himiko, Freyja, Genil, Cypris, Angelica, Yatagarasu, Gleipnir, Mint, Metis, Paprika, Bellini, Saffron, Thviti, Tablet Angel |
| `drive-check(self, filter=…)`<br>`drive-check(own, filter=…)` | Our vanguard's drive check reveals a card (self: this vanguard's; own: a rear-guard's ability waiting for it; filter= which) | Cycloned, Barbaros, Tyr, Ishtar, Van, Fortuna, Fomalhaut |
| `rested(self, by=own-effect)`<br>`rested(self, by=other-own-effect)`<br>`rested(self, by=other-revelation)`<br>`rested(other-own-RC, by=own-effect)` | This unit (or another rear-guard of ours) is [Rest]ed by an effect of our card (other-own-effect: not this card's; other-revelation: another unit's Revelation) | Senri, Deemed Angel, Detect Angel, Van, Ninnil, Multitask Angel, Tinkling Angel |
| `attacked(own-VC)` | Our vanguard is attacked | Peaker, Quincy the Ghostie |
| `boost(self)`<br>`boost(self, target=VC)`<br>`boost(self, target=VC, filter=…)`<br>`boost(self, filter=…)` | This unit boosts (target= VC or RC: the boosted unit's circle; filter= on the boosted unit) | Cleaving Shade, Dragon Spirit, Evil Shade, Sultana, Amenohoakari, Hephaestus, Preach Angel, Snipe Snake |
| `boosted(self)`<br>`boosted(self, by=filter)` | This unit is boosted (by= on the boosting unit) | God-eating Zombie Shark, Stormride Ghost Ship, Scheduler Angel |
| `battle-end(self, did=attack)`<br>`battle-end(self, did=attack-VC)`<br>`battle-end(self, did=boost-RC)` | The end of a battle in which this unit attacked (a vanguard) or boosted a rear-guard | Megiddo, Negrosonger, Nightzeolla, Bad Bounty, Nightstorm, Negrobone, Amaruda Aphross, Minerva, Fennel |
| `to-drop(self, from=soul)`<br>`to-drop(own, from=soul, filter=…)`<br>`to-drop(self, from=RC, by=hollow)`<br>`to-drop(own, from=RC)`<br>`to-drop(own, from=RC, filter=…)`<br>`to-drop(self, from=RC, by=own-effect-or-cost)` | A card is put into the drop zone (from=, by= how; own-effect-or-cost: by an effect or cost of its owner's card, Hollow included) | Bale the Ghostie, Fatal Shade, Dee, Maltreat Shade, Sea Rumble Banshee, Skeleton Assault Soldier, Grenache, Nightrose, Negrolazy, Cody the Ghostie, Screaming Banshee, Cider, Claimer Harry, Leyding, Awanami, Nyx, Achernar, Denebola, Fenrir, Hati, Jormungand, Norn, Jotun, Genil, Yatagarasu, Hesperis, Melissa, Rooibos, Grappa, Valencia, Anis, Oneon, Chamomile, Cardamon, Rosemary, Tahro, Achlis |
| `retired(self, from=RC)`<br>`retired(own)` | A unit is retired (by an effect, a cost, the rules, or Hollow) | Demetria, Seawall Banshee, Mick the Ghostie and Family |
| `discarded(self, from=hand, as=g-guardian-cost)`<br>`discarded(self, from=hand, as=stride-cost)`<br>`discarded(self, from=hand, as=g-guardian-cost, by=name("…"))`<br>`discarded(self)` | This card is discarded from hand (as= for which cost; by= the card whose cost it pays, e.g. the G guardian being called) | Bernard the Ghostie, Dewey the Ghostie, Iouun, Eir, Laurier |
| `legion(self)`<br>`legion(own-VC)` | This unit Legions (self), or our vanguard Legions (own-VC) | Pinot Gris, Pinot Blanc, Pinot Noir, Freyja |
| `shuffle(opp, by=own-effect)` | The opponent (opp) or we (own) shuffle the deck by an effect of their own card | Bluroon |
| `removed-for-g-assist(self)` | This card is removed from the hand by the G assist step | Sunny |
| `phase-start(turn, own)`<br>`phase-start(ride, own)`<br>`phase-start(main, own)`<br>`phase-start(battle)` | Our turn (its beginning) / ride / main / battle phase starts | Gyze, Nightrose, Basskirk, Nightrunner, Plegeton, Skeleton Colossus, Skeleton Demon World Knight |
| `step(guard, own-attacked)`<br>`step(drive, own)` | Used in this step by the rules (STRIDE, G GUARDIAN); as an AUTO, step(guard, own-attacked): the guard step of a battle in which our unit is attacked begins; step(drive, own): our drive step begins | Ractome, Sebreeze, Dizmel, Merindol, Magum, Agleam, Scryew, Atmos, Colburn, Madew, Blizza, Valancher, Cycloned, Neon Gyze, Megiddo, Maread, Oriana, Negrosonger, Negronora, Negromode, Deep Corpse Dragon, Jumble Dragon, Big Obadiah, Obadiah, Negrolily, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Blueheart, Nightzeolla, Goauche, Immortal Galleon, Bad Bounty, Skeleton Assault Soldier, Ultima, Tyr, Amaruda Aphross, Ishtar, Inanna, Pallas Athena, Iris, Tagwoot, Doom Brace, Marduk, Vanargandr, Fenrir, Urth, Demeter, Aanavarta, Hanasatsuki, Jagdanarruga, Eir, Minerva, Muspell, Laurier, Nasturtium, Clove |

## 2. Conditions

Used in `cond` and in `if=`. A term is a named condition below, or a counter (section 3) compared with a number: `souled≥2`, `drop-count≤5`, `opp-vc-grade=2`. Terms joined with `&` must all hold. An unknown condition never holds.

| Code | Meaning | Cards |
|---|---|---|
| `GB(#)` | Generation Break n or more | Connell, Bobo, Peaker, Hyakko, Gororo, Negronora, Nightrose, Dragut, Immortal Galleon, Bale the Ghostie, Dianne, Cemetery Dragon, Bone Dragon, Fabian the Ghostie, Fatal Shade, Dee, Forbidden Space Banshee, Gast Dragon, Supreme Solger, Guile Shade, Gianmario, Headstart Zombie, Jackie the Ghostie, Sultana, Madness Franky, Maltreat Shade, Nightstorm, Colombard, Quincy the Ghostie, Rambling Shade, Sea Rumble Banshee, Seawall Banshee, Skeleton Cannoneer, Skeleton Marauder, Skeleton Underling Pirate, Blackgick, Swordmaster Mimic, Undead Knight of the Cursing Spear, Grenache, Negrolazy, Negrobone, Negrorook, Zombie Whale of the Ocean Depths, Mick the Ghostie and Family, Screaming Banshee, Wild Seas Banshee, Inanna, Pallas Athena, Vanargandr, Fenrir, Minerva, Laurier, Azusa, Senri, Gjoll, Claimer Harry, Neiros, Hephaestus, Detect Angel, Van, Leyding, Flying Lapwing, Ninnil, Nakisawame, Awanami, Ereshkigal, Hestia, Svava, Multitask Angel, Markab, Hati, Jormungand, Freyja, Jotun, Genil, Bragi, Gleipnir, Dreaming Dragon, Tahro, Tablet Angel |
| `LB(#)` | Limit Break: n or more cards in our damage zone (or lb-always for our vanguard; lb-change lowers n for one vanguard ability) | Nightzeolla, Nightsnow, Cocytus "Яeverse", Cocytus, Nightmist, Artemis, Mizuha, Iwanagahime, Persephone, Fortuna, Justitia, Procyon, Minerva, Himiko, Angelica, Brynhildr, Yatagarasu, Metis, Saffron |
| `1/turn` | Once per turn | Merindol, Valancher, Mowark, Doxic, Maread, Big Obadiah, Cocytus Negative, Nightmist, Dragut, Blueheart, Nightrose, Hesketh the Ghostie, Nightsnow, Blackgick, Tyr, Amaruda Aphross, Inanna, Doom Brace, Jagdanarruga, Minerva, Muspell, Nasturtium, Senri, Claimer Harry, Neiros, Detect Angel, Justitia, Ereshkigal, Svava, Nyx, Expel Angel, Verthandi, Tinkling Angel, Mint, Anis |
| `1/battle` | Once per battle ("can't be used for the rest of that battle") | Yatagarasu |
| `self-attacked` | During a battle in which this unit is attacked | Yatagarasu |
| `hand>opp-hand` | We have more cards in hand than the opponent | Greed Shade |
| `rc>opp-rc` | We have more rear-guards than the opponent | Kayanarumi |
| `hand<opp-hand` | We have fewer cards in hand than the opponent | Undead Pirate of the Frigid Night |
| `own-non-clan(Granblue)` | We have a vanguard or rear-guard not of this clan | Deadly Swordmaster |
| `middle-column-other-unit`<br>`middle-column-other-unit(filter)` | We have another unit (matching the filter) in the middle column (on the back center RC) | Negrobolt, CEO Yggdrasil, Mint |
| `not-self-hollowed` | This unit is not hollowed | Headstart Zombie |
| `battle-phase` | During a battle phase (either player's) | Bale the Ghostie |
| `vc-is(filter)` | Our vanguard matches the filter, e.g. vc-is(has-revelation) | Deemed Angel, Ninnil, Awanami, Iouun, Expel Angel, Tinkling Angel, Star |
| `that-is(filter)` | The card the timing was about matches the filter, e.g. the card a drive check revealed | Ishtar |
| `self-woke` | An earlier step of this ability stood this unit from rest | Ereshkigal |
| `put-bottom` | An earlier step put the looked-at card on the bottom of the deck (look-top(1, top-or-bottom)) | Senri |
| `picked(#)` | The player picked this effect (1 = the first) in an earlier choose(…) | Fenrir |
| `that-by-revelation` | The card the timing was about was moved by a Revelation ability | Azusa, Kotonoha |
| `own-VC-attacked` | During a battle in which our vanguard is attacked | Secret Elsie |
| `self-on-VC` | This unit is our vanguard | Svava |
| `soul-has-chosen-name` | Our soul has a card with the same card name as a unit an earlier step chose (choose-unit) | Hanasatsuki |
| `own-turn` | During our turn | Cycloned, Air Elemental Fwarlun, Pichan, Captain Nightmist, Clemmie the Ghostie, Dianne, Nightmist, Barbaros, Nightrose, Azusa, Kotonoha, Orion, Sirius, Fenrir, Skuld, Jotun, Genil, Verthandi, Dreaming Dragon, Rosemary |
| `opp-turn` | During the opponent's turn | Bufoo |
| `opp-vc-attacking` | During a battle in which the opponent's vanguard attacked | Colburn, Juge |
| `self-faceup` | This card is face up (e.g. in the G zone) | Cycloned |
| `self-hollowed` | This card is hollowed | Dianne, Fabian the Ghostie, Fatal Shade, Gast Dragon, Supreme Solger, Guile Shade, Gianmario, Headstart Zombie, Jackie the Ghostie, Madness Franky, Maltreat Shade, Nightstorm, Rambling Shade, Sea Rumble Banshee, Seawall Banshee, Skeleton Assault Soldier, Skeleton Cannoneer, Skeleton Marauder, Skeleton Underling Pirate, Swordmaster Mimic, Grenache, Nightrose, Negrolazy, Negrorook, Zombie Whale of the Ocean Depths, Mick the Ghostie and Family, Screaming Banshee |
| `vc-name("…")` | Our vanguard (or its heart) has this word in its name | Bale the Ghostie, Fatal Shade, Maltreat Shade, Quincy the Ghostie, Seawall Banshee, Nightrunner, Nightjasper, Prisoner Dragon, Nightcrow, Slash Shade, Styx, Plegeton, Nightalert, Negrolazy, Negrobone, Raisruler, Rampage Shade, Chicory, Stevia, Gjoll, Jupiter, Yuno, Skuld, Pure Angel, Freyja, Norn, Jotun, Bragi, Gelgja, Rooibos, Jasmine, Thyme, Bellini, Oneon, Cardamon, Rosemary, Achlis, Shiroma |
| `heart-name("…")` | One of our heart cards has this word in its name (the heart's Legion mate is a heart card too) | Cocytus Negative, Nightmist, Urth, Demeter, Nasturtium, Clove |
| `vc-clan("…")` | Our vanguard is of this clan | Captain Nightmist, Dancing Cutlass, Deadly Nightmare, Deadly Spirit, Deadly Swordmaster, Thanatos, Corrupt Dragon, Malefic Dragon, Skull Dragon, Nightstorm, Peter the Ghostie, Ruin Shade, Samurai Spirit, Sea Strolling Banshee, Skeleton Swordsman, Pietro, Negromarl, Rough Seas Banshee, Angelic Wiseman, Sahohime, Shitateruhime, Callaway, Clever Jake, Radish, Hazard Bob, Achernar, Denebola, La Superba, Ordain Owl, Pineapple Law, Aegis, Spectral Sheep, Cumin, Melissa, Grappa, Valencia, Chamomile, Saffron |
| `souled-name("…")` | This ability put a card with this word in its name into the soul | Daylight Angel |
| `name-in-drop("…")` | A card with this word in its name is in our drop zone | Captain Nightmist, Waterspout Djinn |
| `self-legion` | This unit is our vanguard and is Legion | Negrobolt, CEO Yggdrasil, Nyx, Cypris, Mint, Anis |
| `legioned-this-turn` | We Legioned this turn | Fennel, Anis |
| `vc-legion` | Our vanguard is Legion | Cleaving Shade, Pray Angel, Preach Angel |
| `self-boosted` | This unit is attacking and is boosted | Colombard, Gleipnir |
| `rode` | This ability rode a card | Mowark, Skeleton Colossus, Skeleton Demon World Knight |
| `called-has-hollow` | A card this ability called has Hollow | Nightrose |
| `opp-no-ride-last-turn` | No unit was ridden on the opponent's VC during their preceding turn | Sebreeze, Twitterun |
| `while(stride-cost)` | Only while doing this (CONT): stride-cost = paying the stride cost | Gororo, Tommy the Ghostie Brothers, Chad the Ghostie, Skoll, Flap Angel, Musshussu |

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
| `soul-dropped-this-turn` | Cards put into our drop zone from our soul this turn |
| `souled-this-turn` | Cards put into our soul by card effects this turn |
| `damaged-this-turn` | Cards put into our damage zone this turn |
| `opp-vc-attacks` | Times the opponent's vanguard attacked this turn (0 during our turn) |
| `opp-vc-power` | The Power of the opponent's vanguard (e.g. our attack's battle opponent) |
| `that-power` | The original Power of the card the triggering event was about |
| `hearts` | Our heart cards (the Legion mate of a heart counts too) |
| `count-in-soul(filter)` | Cards in our soul matching the filter |
| `souled`<br>`souled(filter)` | Cards this ability put into the soul |
| `called`<br>`called(filter)` | Cards this ability called |
| `returned`<br>`returned(filter)` | Cards this ability returned to the deck |
| `charged`<br>`charged(filter)` | Cards this ability soul charged |
| `soul-charged(filter)` | Cards this ability soul charged |
| `stood`<br>`stood(filter)` | Units this ability stood |
| `woke`<br>`woke(filter)` | Units this ability stood that were rested ("if you [Stand] it") |
| `retired`<br>`retired(filter)` | Units this ability retired |
| `milled`<br>`milled(filter)` | Cards this ability put into the drop zone from the deck |
| `dropped`<br>`dropped(filter)` | Cards this ability put into the drop zone from the soul (soul-to-drop) |
| `self-power` | This unit's Power now (power(+self-power, self): double it) |
| `hollowed` | Our hollowed units |
| `hollow-milled` | Cards with Hollow this ability put into the drop zone from the deck |

## 4. Costs

Codes that can be paid as a cost (the engine checks whether they can be paid before offering the ability).

| Code | Meaning | Cards |
|---|---|---|
| `CB(#)`<br>`CB(#, filter=name("…"))` | Counter Blast: turn face-up damage face down (filter= which ones) | Sebreeze, Atmos, Blizza, Valancher, Mowark, Pichan, Barigiran, Megiddo, Maread, Oriana, Negrosonger, Big Obadiah, Negrolily, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Blueheart, Nightzeolla, Goauche, Bad Bounty, Captain Nightkid, Captain Nightmist, Carl the Ghostie, Child Frank, Thanatos, Dianne, Bone Dragon, Skull Dragon, Fabian the Ghostie, Dee, Forbidden Space Banshee, Gast Dragon, Guile Shade, Hesketh the Ghostie, Nightsnow, Cocytus, Basskirk, Madness Franky, Nightstorm, Monster Frank, Peter the Ghostie, Pinot Blanc, Colombard, Quincy the Ghostie, Reef Banshee, Samurai Spirit, Sea Rumble Banshee, Prisoner Dragon, Slash Shade, Plegeton, Nightalert, Skeleton Assault Troops Captain, Skeleton Cannoneer, Skeleton Marauder, Blackgick, Undead Knight of the Cursing Spear, Negrolazy, Negrobone, Negromarl, Negrobolt, Raisruler, Cody the Ghostie, Ultima, Amaruda Aphross, Inanna, Marduk, Fenrir, Urth, Demeter, Nasturtium, Sahohime, Tamayorihime, Tatsutahime, Touka, Stevia, Gjoll, Callaway, Clever Jake, Svalinn, Radish, Deemed Angel, Neiros, Felicitate Taro, Flying Lapwing, Ninnil, Justitia, Hestia, Hazard Bob, Joyous Jiro, Multitask Angel, Procyon, Minerva, Nega-keiopojisis, Pineapple Law, Amaruda, Pure Angel, Freyja, Daylight Angel, Angelica, Brynhildr, Aegis, Snipe Snake, Gleipnir, Vivid Rabbit, Mint, Metis, Star, Fennel, Melissa, Rooibos, Jasmine, Anis, Oneon, Chamomile, Cardamon |
| `SB(#)`<br>`SB(#, filter=name("…"))` | Soul Blast: put cards from the soul into the drop zone (filter= which ones; the player picks when more could pay and they aren't all the same card) | Pokkur, Tear, Zarzan, Barigiran, Negronora, Negromode, Goauche, Dancing Cutlass, Deadly Nightmare, Deadly Spirit, Dragon Spirit, Fatal Shade, Demetria, Guile Shade, Nightsnow, Basskirk, Nightstorm, Sea Strolling Banshee, Seawall Banshee, Blackgick, Nightrose, Negrolazy, Tyr, Amaruda Aphross, Ishtar, Doom Brace, Marduk, Vanargandr, Fenrir, Urth, Jagdanarruga, Minerva, Clove, Angelic Wiseman, Artemis, Medusa, Mizuha, CEO Yggdrasil, Neiros, Iwanagahime, Persephone, Fortuna, Justitia, Ereshkigal, Svava, Nyx, Procyon, Nega-keiopojisis, Angelica, Brynhildr, Verthandi, Yatagarasu, Mint, Fennel, Anis |
| `RC-SB(#)` | RC Soul Blast: put cards from the soul of this rear-guard into the drop zone | - |
| `flip-G-up(#, filter=same-name)`<br>`flip-G-up(#, filter=G-GUARDIAN)` | Turn a face-down card in our G zone face up | Merindol, Blizza, Maread, Negrosonger, Negronora, Big Obadiah, Nightrose, Goauche, Amaruda Aphross, Ishtar, Inanna, Vanargandr, Urth, Jagdanarruga, Minerva, Muspell, Laurier |
| `bind-own(#, filter=…)` | Bind chosen rear-guards of ours face up (a cost) | Hyakko |
| `remove-self` | Remove this unit from the game (a cost) | Honoly |
| `bind(self)`<br>`bind(self + 1 heal-trigger from drop)` | Bind cards face up (this card, and another Heal trigger from the drop zone) | Skeleton Assault Soldier, Dewey the Ghostie, Screaming Banshee, Jotun, Eir |
| `mill(#)`<br>`mill(≤#)` | Put cards from the top of the deck into the drop zone (≤n: the player chooses up to n) | Deep Corpse Dragon, Jumble Dragon, Cocytus Negative, Evil Shade, Gast Dragon, Supreme Solger, Guiding Zombie, Headstart Zombie, Hesketh the Ghostie, Cocytus "Яeverse", Matt the Ghostie, Peter the Ghostie, Rambling Shade, Ruin Shade, Nightrunner, Nightjasper, Nightrose, Raistutor, Pinot Noir |
| `discard(#)`<br>`discard(#, filter=heal)`<br>`discard(n, grade-sum≥3)` | Discard cards from hand (filter= which ones) | Ractome, Sebreeze, Dizmel, Merindol, Magum, Agleam, Scryew, Atmos, Colburn, Madew, Blizza, Valancher, Cycloned, Sunny, Neon Gyze, Megiddo, Maread, Oriana, Negrosonger, Negronora, Negromode, Deep Corpse Dragon, Jumble Dragon, Big Obadiah, Obadiah, Negrolily, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Blueheart, Nightzeolla, Goauche, Immortal Galleon, Bad Bounty, Dee, Freddy the Ghostie, Gust Jinn, King Seahorse, Gina, Seawall Banshee, Nightspinel, Skeleton Colossus, Skeleton Demon World Knight, Tommy the Ghostie Brothers, Undead Pirate of the Cursed Rifle, Waterspout Djinn, Bernard the Ghostie, Ultima, Tyr, Amaruda Aphross, Ishtar, Inanna, Pallas Athena, Iris, Tagwoot, Doom Brace, Marduk, Vanargandr, Fenrir, Urth, Demeter, Aanavarta, Hanasatsuki, Jagdanarruga, Eir, Minerva, Muspell, Laurier, Nasturtium, Clove, Hel, Kibitsuhime, Fortuna, Kushinada, Markab, Skoll, Flap Angel, Jotun, Spectral Sheep, Rooibos, Framboise |
| `reveal(#, filter=…)` | Reveal cards from hand (they stay in hand) | Tommy the Ghostie Brothers, Skoll, Flap Angel |
| `soul-in(self)` | Put this unit into the soul (usually a cost) | Captain Nightkid, Pinot Gris, Forbidden Space Banshee, Guiding Zombie, Guile Shade, Matt the Ghostie, Peter the Ghostie, Gina, Styx, Skeleton Assault Troops Captain, Graham the Ghostie, Howard the Ghostie, Rampage Shade, Rough Seas Banshee, Wild Seas Banshee, Stevia, Cluster Hamster, Van, Leyding, Nakisawame, Daylight Angel, Pray Angel, Spectral Sheep, Vivid Rabbit, Koroha, Cinnamon, Kukurihime, Feeling Angel, Thviti, Tablet Angel, Transport Harpy |
| `to-deck-bottom(self)`<br>`to-deck-bottom(that-card)` | Put this card (or that card: the one the timing was about, if it is still in the drop zone) on the bottom of the deck (self: usually a cost, from the drop zone) | Bale the Ghostie, Fatal Shade, Maltreat Shade, Claimer Harry, Felicitate Taro, Joyous Jiro, Gelgja, Tahro |
| `drop-to-deck-bottom(#, filter=…)` | Put chosen drop zone cards on the bottom of the deck (a cost) | Seawall Banshee, Touka, Skuld, Ordain Owl, Expel Angel |
| `soul-from(hand+RC, n=#)` | Put a total of n chosen cards from our hand and rear-guards into the soul (a cost) | Aanavarta |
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
| `CC(#)`<br>`CC(#, per=hearts)` | Counter Charge: turn face-down damage face up (the player picks which when there are more; per= a counter multiplies it) | Bobo, Tear, Bale the Ghostie, Gianmario, King Serpent, Maltreat Shade, Matt the Ghostie, Sea Rumble Banshee, Nightjasper, Pietro, Grenache, Waterspout Djinn, Negrolazy, Dewey the Ghostie, Demeter, Muspell, Claimer Harry, Fenrir, Flying Lapwing, Hel, Anis, Eir |
| `damage-facedown(#)` | Turn face-up damage face down (not as a cost) | - |
| `SC(#)`<br>`SC(≤#)`<br>`SC(#, per=hearts)` | Soul Charge: put cards from the top of the deck into the soul (≤n: the player chooses up to n; per= a counter multiplies it) | Bobo, Gianmario, King Serpent, Basskirk, Matt the Ghostie, Nightjasper, Negrolazy, Dewey the Ghostie, Tyr, Amaruda Aphross, Inanna, Doom Brace, Fenrir, Demeter, Nasturtium, Amenohoakari, Sahohime, Tamayorihime, Tatsutahime, Neiros, Hephaestus, Existence Angel, Flying Lapwing, Kibitsuhime, Persephone, Awanami, Hestia, Skuld, Himiko, Amaruda, Freyja, Pray Angel, Angelica, Gelgja, Artemis, Gleipnir, Mint, Metis, Star, Cumin, Fennel, Rooibos, Jasmine, Grappa, Valencia, Cinnamon, Anis, Rosemary, Lot Angel, Eir |
| `RC-SC(#)` | RC Soul Charge: put cards from the top of the deck into the soul of this rear-guard | - |
| `flip-G-up-effect(≤#, filter=…)` | Turn up to n matching face-down cards in our G zone face up (an effect) | Mowark, Zarzan |
| `bind-G(n≤#, filter=…)` | Bind up to n matching cards from our G zone face up | - |
| `G-to-drop(self)` | Put this card from the G zone into the drop zone | Twitterun |
| `to-G(self)` | Put this card into our G zone face up | Neon Gyze |
| `bind-opp-hand(#, random)` | Bind cards chosen at random from the opponent's hand face down (counter bound) | Medusa |
| `bound-to-opp-hand(at=turn-end)` | The opponent puts the cards bound by this effect into their hand | Medusa |
| `draw(#)`<br>`draw(≤#)`<br>`draw(#, who=all)`<br>`draw(retired)` | Draw cards (≤n: the player chooses up to n; who=all: every player draws, we first; a counter: that many, e.g. retired = one per unit this ability retired) | Ractome, Agleam, Valancher, Twitterun, Sunny, Zarzan, Dragut, Dancing Cutlass, Dee, King Seahorse, Peter the Ghostie, Gina, Silver, Sea Strolling Banshee, Nightalert, Skeleton Cannoneer, Bernard the Ghostie, Rampage Shade, Rough Seas Banshee, Screaming Banshee, Wild Seas Banshee, Amaruda Aphross, Fenrir, Muspell, Artemis, Gjoll, Callaway, Cluster Hamster, Deemed Angel, Van, Flying Lapwing, Persephone, Nakisawame, Hestia, Svava, Nyx, Markab, Skuld, Himiko, Amaruda, Pure Angel, Freyja, Expel Angel, Daylight Angel, Angelica, Brynhildr, Spectral Sheep, Yatagarasu, Gleipnir, Metis, Anis, Dreaming Dragon, Kukurihime, Thviti, Tablet Angel, Shiroma |
| `search(deck→hand, n≤#, filter=…)`<br>`search(deck→drop, n≤#, filter=…)`<br>`search(deck→soul, n≤#, filter=…)`<br>`search(deck→hand, n≤#, filter=…, look=top-#)`<br>`search(deck→drop, n≤#, filter=…, look=top-#)`<br>`search(deck→drop, n≤#, look=top-#)`<br>`search(deck→hand, n≤#, filter=…, shuffle=later)` | Search the deck (or its top n, look=top-n) for cards, put them into hand, the drop zone or the soul, then shuffle (shuffle=later: a later shuffle(deck) step does it, when the card does something in between) | Bwah, Barigiran, Negrosonger, Big Obadiah, Obadiah, Captain Nightkid, Chappie the Ghostie, Forbidden Space Banshee, Headstart Zombie, Nightstorm, Skeleton Assault Troops Captain, Tommy the Ghostie Brothers, Performing Zombie, Artemis, Persephone, Procyon, Skoll, Flap Angel, Vivid Rabbit, Fennel |
| `look(#, hand=1, soul=1, rest=drop)`<br>`look(#, soul=n≤1, rest=drop)`<br>`look(#, hand=1, soul=1)`<br>`look(#, reveal, soul=n≤1, rest=drop)`<br>`look(#, soul=1, rest=drop)`<br>`look(#, hand=1, rest=soul)` | Look at (or reveal) the top cards of the deck: some to hand, some to the soul, the rest to the drop zone | Stevia, Fenrir, Bennu, Daylight Angel, Angelica, Verthandi, Thyme, Shiroma |
| `to-soul(drop, n≤#, filter=…)`<br>`to-soul(drop, n=#, filter=…)`<br>`to-soul(drop, all, filter=…)`<br>`to-soul(self)`<br>`to-soul(hand, n=#)` | Put cards from the drop zone or the hand (or this unit) into the soul (filter different-grades = all chosen differ in grade) | Iris, Tagwoot, Urth, Jagdanarruga, Eir, Cider, Artemis, Shiny Angel, Hemera, Markab, Nega-keiopojisis, Freyja, Iouun, Genil, Bragi, Angelica, Yatagarasu, Laurier |
| `to-deck(drop, all)`<br>`to-deck(drop+soul, n=#..#, filter=…)` | Return cards to the deck (filter same-grade = all chosen share a grade) | Laurier, Dreaming Dragon |
| `to-deck-top(self)` | Put this unit on the top of the deck | Dreaming Dragon, Shiroma |
| `return-to-deck(self)` | Shuffle this card from the drop zone into the deck | Mick the Ghostie and Family |
| `to-hand(drop, n≤#, filter=…)`<br>`to-hand(drop, n=#, filter=…)`<br>`to-hand(self)`<br>`to-hand(boosted)` | Return cards from the drop zone (or this card, or the unit this card boosted) to hand (n= choose exactly that many when there are) | Madew, Valancher, John the Ghostie, Seawall Banshee, Touka, Jotun, Rooibos |
| `shuffle(deck)` | Shuffle the deck | Laurier, Hazard Bob, Skoll, Pineapple Law, Flap Angel, Dreaming Dragon, Shiroma |
| `soul-to-drop(n≤#)`<br>`soul-to-drop(any)` | Put up to n (any: any number of) chosen soul cards into the drop zone (an effect; counter dropped) | Goauche, Pallas Athena, Muspell, Secret Elsie |
| `deck-bottom-to-hand(1)` | Put the bottom card of the deck into the hand | Ereshkigal |
| `look-top(1, top-or-bottom)`<br>`look-top(1, top-or-soul)`<br>`look-top(#, order)`<br>`look-top(#, keep-top)` | Look at the top card of the deck and put it on the top or the bottom (top-or-soul: on the top or into the soul); order: look at the top n and put them back in the order the player picks (first picked = top); keep-top: the player keeps up to n of them on top in the order picked and the rest go to the bottom in the order picked | Gina, Tyr, Vanargandr, Senri, Fenrir, Felicitate Taro, Persephone, Joyous Jiro |
| `reveal-until(filter, hand=n≤# & filter, rest=drop)` | Reveal cards from the top of the deck until one matches; choose some for hand (hand= how many and which), the rest go to the drop zone | Demetria |
| `search-call(deck, n=#, call=#, to=different, rest=deck-top)` | Search the deck for n cards, shuffle, call some of them to separate RC (call=), put the rest on top of the deck in any order | Ultima |
| `cant-be-chosen(self, by=opp)`<br>`cant-be-chosen(chosen, by=opp, until=turn-end)` | The unit can't be chosen by the effects of the opponent's cards (like Resist) | Dizmel, Peaker |
| `lose-all-abilities(opp-same-column, until=turn-end)` | The units lose all their abilities and can't gain new ones until the end of the turn | Pichan |
| `unlock(own, n=#)` | Choose our locked cards and unlock them | Pokkur, Justitia |
| `stride-from-G-faceup(name("…"))` | STRIDE a face-up G unit with this name from our G zone on VC | Barigiran |
| `hand-keep(both, #)` | Each player keeps that many cards of their choice in hand and discards the rest | Mistof |
| `damage-check-bind-self(self)` | We may bind this unit instead of a damage check (CONT, read by the rules before each damage check) | Bufoo |
| `call(drop→RC, n≤#, filter=…)`<br>`call(hand→RC, n≤#, filter=…)`<br>`call(bind→RC, n=#, filter=…, to=different)`<br>`call(drop→RC, n≤#, to=different-rows)`<br>`call(drop→RC, n≤#, to=different-occupied)`<br>`call(deck→GC, n=#, rest)`<br>`call(deck→GC, n=#)`<br>`call(deck→GC, n=dropped)`<br>`call(deck→GC, n=#, filter=…, rest, else=drop)`<br>`call(hand+drop→RC, n≤#, filter=…, to=empty)`<br>`call(drop→RC, n=#, filter=that-card)`<br>`call(drop→RC, n≤#, to=different)`<br>`call(drop→RC, n≤#, filter=…, to=same-column)`<br>`call(drop→RC, n≤#, filter=…, to=not-self)`<br>`call(drop→GC, n≤#, filter=different-grades)`<br>`call(self→RC)`<br>`call(self→RC, to=empty)`<br>`call(self→RC, to=same-column)`<br>`call(self→GC)`<br>`call(G→GC, self)` | Call cards from hand / drop / bind to rear-guard circles (to= empty / different / different-rows / different-occupied (circles with a unit) / not-self / same-column) or to the guardian circle; self = this card from the soul or the drop zone; deck→GC = the top cards of the deck | Ractome, Dizmel, Gyze, Agleam, Scryew, Colburn, Zarzan, Megiddo, Maread, Oriana, Negrosonger, Negronora, Negromode, Deep Corpse Dragon, Jumble Dragon, Big Obadiah, Obadiah, Negrolily, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Blueheart, Goauche, Immortal Galleon, Captain Nightkid, Captain Nightmist, Carl the Ghostie, Deadly Nightmare, Deadly Spirit, Thanatos, Dianne, Skull Dragon, Fabian the Ghostie, Fatal Shade, Pinot Gris, Forbidden Space Banshee, Demetria, Gast Dragon, Guiding Zombie, Guile Shade, Nightsnow, Cocytus "Яeverse", Cocytus, Basskirk, Madness Franky, Matt the Ghostie, Nightstorm, Peter the Ghostie, Pinot Blanc, Colombard, Quincy the Ghostie, Reef Banshee, Gina, Barbaros, Samurai Spirit, Sea Rumble Banshee, Nightrunner, Prisoner Dragon, Nightcrow, Slash Shade, Nightspinel, Styx, Plegeton, Skeleton Assault Soldier, Skeleton Assault Troops Captain, Skeleton Marauder, Blackgick, Undead Knight of the Cursing Spear, Grenache, Negrolazy, Negrobone, Negromarl, Negrobolt, Raisruler, Raistutor, Pinot Noir, Cody the Ghostie, Hades Steersman, Iris, Tagwoot, Aanavarta, Hanasatsuki, Eir, Laurier, Artemis, Amenohoakari, Tamayorihime, Stevia, Cluster Hamster, Svalinn, Van, Leyding, Nakisawame, Fenrir, Daylight Angel, Pray Angel, Secret Elsie, Aegis, Spectral Sheep, Tinkling Angel, Vivid Rabbit, Melissa, Rooibos, Koroha, Cinnamon, Anis, Oneon, Chamomile, Cardamon |
| `ride(self)`<br>`ride(self, rest)`<br>`ride(self, stand)`<br>`ride(drop→VC, n≤1, filter=…)`<br>`ride(drop→VC, n≤1, filter=…, rest)`<br>`ride(drop→VC, n≤1, filter=…, stand)`<br>`ride(deck→VC, n≤1, filter=…, stand)`<br>`ride(deck→VC, n≤1, filter=…, look=top-#)` | Ride this card, or a chosen card, from the drop zone or the deck (deck→VC: search it (look=top-n: among the top n), then shuffle; rest = as [Rest], stand = as [Stand], neither = as the old vanguard was; the old vanguard goes to the soul) | Mowark, Nightzeolla, Bad Bounty, Deadly Swordmaster, Nightsnow, Monster Frank, Plegeton, Skeleton Colossus, Skeleton Demon World Knight, Spirit Exceed, Artemis |
| `legion(#, name("…"))` | Legion with the named card (ACT of the vanguard; once per turn, the opponent's vanguard grade 3 or greater, return 4 drop zone cards to the deck) | Negrobolt, Pinot Noir, CEO Yggdrasil, Nyx, Cypris, Mint, Fennel, Anis |
| `no-normal-ride(if=rode)` | We can't normal ride for the rest of this turn's ride step | Skeleton Colossus, Skeleton Demon World Knight |
| `to-G-faceup(self)` | Put this unit into the G zone face up (a G unit on VC: its heart is the vanguard again; a rear-guard: it leaves the field, e.g. Twitterun) | Twitterun, Nightzeolla, Bad Bounty |
| `retire(target)`<br>`retire(opp-RC, n≤#)`<br>`retire(opp-RC, n=#)`<br>`retire(own, target=boosted)`<br>`retire(own, target=called, at=turn-end)` | Retire units | Nightmist, Immortal Galleon, Dianne, Ghoul Dragon, Skull Dragon, Fabian the Ghostie, Fatal Shade, Gast Dragon, Supreme Solger, Guile Shade, Gianmario, Headstart Zombie, Jackie the Ghostie, Madness Franky, Maltreat Shade, Nightstorm, Rambling Shade, Sea Rumble Banshee, Seawall Banshee, Nightrunner, Styx, Plegeton, Skeleton Assault Soldier, Skeleton Cannoneer, Skeleton Marauder, Skeleton Underling Pirate, Blackgick, Swordmaster Mimic, Grenache, Nightrose, Negrolazy, Negrobone, Negrorook, Raisruler, Raistutor, Zombie Whale of the Ocean Depths, Mick the Ghostie and Family, Screaming Banshee, Iwanagahime, Brynhildr, Hesperis |
| `retire-recall(that)` | Retire that opponent's rear-guard; the opponent looks at the top card of their deck and calls it to a (RC) they choose | Jagdanarruga |
| `lose-ability(self, until=turn-end)`<br>`lose-ability(self, Restraint, until=turn-end)` | This unit loses this ability (or a keyword) until the end of the turn | Demetria, Stormride Ghost Ship |
| `opp-retires(opp-RC, n=#)`<br>`opp-retires(opp-RC, n=soul-charged(filter))` | The opponent chooses and retires that many of their own rear-guards | Dragut, Inanna |
| `choose-unit(target)` | Choose units (nothing happens to them; later steps refer to them as chosen) | Tagwoot, Hanasatsuki |
| `stand(target)`<br>`stand(own, filter=…)`<br>`stand(own-RC, filter=…)`<br>`stand(own, filter=…, at=battle-end)` | Stand units | Cycloned, Hesketh the Ghostie, Amaruda Aphross, Ishtar, Minerva, Nakisawame, Ereshkigal, Multitask Angel, Procyon, Gelgja, Yatagarasu, Tinkling Angel, Tahro |
| `rest(self)` | [Rest] this unit (an effect, e.g. called as [Rest]) | Hesketh the Ghostie, Nightrunner |
| `swap(self, other-own-RC)` | Switch this rear-guard with another of our rear-guards (may skip) | Megiddo |
| `hollow(self)`<br>`hollow(called)`<br>`hollow(other-own-RC, n≤#, filter=…)` | Hollow: the unit is retired at the end of the turn (the player may choose not to hollow itself; other-own-RC: may choose another rear-guard) | Nightrose, Dianne, Fabian the Ghostie, Fatal Shade, Gast Dragon, Supreme Solger, Guile Shade, Gianmario, Headstart Zombie, Jackie the Ghostie, Madness Franky, Maltreat Shade, Nightstorm, Rambling Shade, Sea Rumble Banshee, Seawall Banshee, Skeleton Assault Soldier, Skeleton Cannoneer, Skeleton Marauder, Skeleton Underling Pirate, Swordmaster Mimic, Grenache, Negrolazy, Negrorook, Zombie Whale of the Ocean Depths, Mick the Ghostie and Family, Screaming Banshee |
| `revelation(self)` | Revelation: look at the top card of the deck, you may put it into the soul; if you do, [Rest] one of your standing rear-guards (a rear-guard's Revelation under revelation-change: look at two, up to one into the soul, the rest back on top in any order) | Amaruda Aphross, Ishtar, Inanna, Azusa, Kotonoha, Renge, Senri, Gjoll, Deemed Angel, Detect Angel, Felicitate Taro, Ninnil, Kibitsuhime, Ningal, Awanami, Ereshkigal, Svava, Joyous Jiro, Multitask Angel, Amaruda, Secret Elsie, Gelgja, Tinkling Angel, Tahro |
| `revelation-change(own-RC)` | Our rear-guards' Revelation becomes: look at two cards from the top of the deck, up to one into the soul, the rest back on top in any order (CONT; read by revelation) | Fenrir |
| `no-hit(own-attacked, until=battle-end)`<br>`no-hit(own-attacked, filter=…, until=battle-end)`<br>`no-hit(own-VC-attacked, until=battle-end)`<br>`no-hit(own-unit, filter=…, until=battle-end)`<br>`no-hit(own-rear-guard, until=turn-end)` | The chosen unit can't be hit this battle (only the attacked one makes a difference); until=turn-end: for the rest of the turn (remembered as chosen) | Dizmel, Rollock, Juge, Sunny, Bikkun, Freddy the Ghostie, Gust Jinn, Seawall Banshee, Waterspout Djinn, Hel, Kibitsuhime, Kushinada, Jotun, Framboise |
| `no-guard-from-hand(opp, grade≥#, until=battle-end)`<br>`no-guard-from-hand(opp, filter=sentinel, until=turn-end)` | The opponent can't call units of grade n or greater from hand to GC for the rest of this battle (filter=sentinel: sentinels, for the rest of the turn) | Amaruda Aphross, CEO Yggdrasil, Fenrir |
| `power(+#, target, until=…)`<br>`power(-#, target, until=…)`<br>`power(+#, self, until=turn-end)`<br>`power(+#, own-VC, until=turn-end)`<br>`power(+#, other-own, n≤#, filter=…, until=turn-end)`<br>`power(+#, front-row ≤#, filter=…)`<br>`power(+#, called, until=turn-end)`<br>`power(+# per souled, own-VC & self, until=turn-end)`<br>`power(+# per # drop, self, until=battle-end)`<br>`power(+#, own-units, n=count-in-drop(filter), until=turn-end)`<br>`power(+# per count-in-soul(filter), own-RC)`<br>`power(-#, self)`<br>`power(+#, own-rear-guard, each=dropped, until=turn-end)`<br>`power(+# per dropped, own-RC, until=turn-end)` | Change Power (until= battle-end or turn-end) | Merindol, Atmos, Blizza, Valancher, Cycloned, Bluroon, Air Elemental Fwarlun, Peaker, Megiddo, Maread, Negrosonger, Jumble Dragon, Big Obadiah, Cocytus Negative, Bartholomew, Nightrose, Goauche, Immortal Galleon, Bale the Ghostie, Arman, Captain Nightmist, Child Frank, Cleaving Shade, Clemmie the Ghostie, Deadly Swordmaster, Corrupt Dragon, Dragon Spirit, Bone Dragon, Malefic Dragon, Skull Dragon, Evil Shade, Fabian the Ghostie, Dee, Gast Dragon, God-eating Zombie Shark, Supreme Solger, Greed Shade, Greedy Mimic, Guile Shade, Gianmario, Hesketh the Ghostie, Nightsnow, Cocytus "Яeverse", Cocytus, Jackie the Ghostie, Basskirk, Nightmist, Sultana, Madness Franky, Maltreat Shade, Nightstorm, Mike the Shipwright, Quincy the Ghostie, Rambling Shade, Ripple Banshee, Gina, Barbaros, Ruin Shade, Sea Rumble Banshee, Prisoner Dragon, Slash Shade, Nightspinel, Nightalert, Skeleton Marauder, Skeleton Underling Pirate, Blackgick, Stormride Ghost Ship, Swordmaster Mimic, Undead Knight of the Cursing Spear, Undead Pirate of the Cursed Rifle, Undead Pirate of the Frigid Night, Negrolazy, Negrobolt, Negrorook, Raisruler, Pinot Noir, Zombie Whale of the Ocean Depths, Graham the Ghostie, Howard the Ghostie, Mick the Ghostie and Family, Rampage Shade, Wild Seas Banshee, Amaruda Aphross, Ishtar, Inanna, Pallas Athena, Doom Brace, Fenrir, Urth, Jagdanarruga, Minerva, Muspell, Nasturtium, Angelic Wiseman, Artemis, Azusa, Kayanarumi, Kotonoha, Mizuha, Renge, Senri, Chicory, Stevia, Gjoll, Clever Jake, CEO Yggdrasil, Radish, Neiros, Detect Angel, Iwanagahime, Felicitate Taro, Van, Ninnil, Fortuna, Justitia, Jupiter, Yuno, Svava, Joyous Jiro, Nyx, Achernar, Antares, Denebola, Fomalhaut, La Superba, Orion, Sirius, Hati, Jormungand, Nega-keiopojisis, Himiko, Ordain Owl, Amaruda, Pure Angel, Freyja, Iouun, Expel Angel, Norn, Genil, Cypris, Bragi, Pray Angel, Preach Angel, Angelica, Brynhildr, Verthandi, Scheduler Angel, Gelgja, Snipe Snake, Mint, Metis, Star, Jasmine, Koroha, Paprika, Bellini, Oneon, Cardamon, Saffron, Kukurihime, Rosemary, Achlis, Feeling Angel, Thviti, Tablet Angel, Transport Harpy |
| `shield(+#, target, until=…)`<br>`shield(+#, self, until=battle-end)`<br>`shield(+#, self, per=returned, until=battle-end)` | Change Shield | Scryew, Colburn, Negromode, Deep Corpse Dragon, Negrolily, Clemmie the Ghostie, Cemetery Dragon, Rambling Shade, Skeleton Swordsman, Iris, Tagwoot, Aanavarta, Hanasatsuki, Eir, Laurier, Shitateruhime |
| `critical(+#, self)`<br>`critical(+#, target, until=…)`<br>`critical(-#, target, until=…)` | Change Critical | Oriana, Nightrose, Amaruda Aphross, Pallas Athena, Urth, Nasturtium, Clove, Mizuha, CEO Yggdrasil, Neiros, Nyx, Fenrir, Nega-keiopojisis |
| `skill(intercept, self)`<br>`skill(boost, self)` | The unit gets a skill icon (intercept, boost) until end of turn | Jackie the Ghostie, Multitask Angel |
| `drive(+#, self)`<br>`drive(-#, stood, until=turn-end)` | Change drive (how many drive checks a vanguard makes) | Minerva |
| `grade(+#, self)` | Change grade (CONT, e.g. while paying the stride cost; read by the rules, see cont.ts) | Gororo, Tommy the Ghostie Brothers, Chad the Ghostie, Skoll, Flap Angel, Musshussu |
| `may-pay(PAY[soul-from(hand+RC, n=#) → critical(-#, opp-unit, until=turn-end)])` | In the middle of an effect: the player may pay the costs in brackets, and if they do, the effects after them happen | Aanavarta |
| `grant(CONT-RC/GC[keyword(Resist)], self, until=turn-end)`<br>`grant(AUTO-RC[turn-end → draw(1)], target, until=turn-end)`<br>`grant(AUTO-RC[attack(own-VC) : soul-in(self) → draw(1)], self, until=turn-end)`<br>`grant(ACT-VC[CB(1) → power(+5000, self)], target, until=turn-end)`<br>`grant(CONT[own-turn & self-hollowed → power(+#, self)], self, until=turn-end)`<br>`grant(AUTO[to-drop(self, from=RC) → bind(self)], self)`<br>`grant(AUTO-VC[to-drop(own, from=GC, filter=…) → to-soul(drop, n=1, filter=that-card)], own-VC, filter=…, until=battle-end)`<br>`grant(CONT-VC[power(+#, own-front-RC, filter=…)], self, until=turn-end)`<br>`grant(AUTO-VC[attack-hit(self, target=VC) : SB(#) → draw(1)], own-VC, until=turn-end)`<br>`grant(AUTO-VC[drive-check(self, filter=…) if may → SC(#)], self, until=turn-end)`<br>`grant(AUTO-VC[step(drive, own) → look-top(#, keep-top)], self, until=turn-end)` | Give units an ability until the end of the turn (until=battle-end: of the battle; filter= which units may get it): AUTO-zone[timing → effect & …] (AUTO-zone[timing : cost & … → effect & …] when the player may pay a cost), ACT-zone[cost & … → effect & …] or CONT[cond & … → effect]; inside a CONT, the unit has it while the CONT's condition holds | Merindol, Bluroon, Megiddo, Dianne, Ghoul Dragon, Gianmario, Sea Rumble Banshee, Nightjasper, Nightalert, Skeleton Assault Soldier, Negrolazy, Mick the Ghostie and Family, Tyr, Vanargandr, Urth, Nasturtium, Clove, Cider, Gjoll, Leyding, Fenrir, Himiko, Pure Angel, Verthandi, Hesperis, Mint |
| `choose(CC(1), SC(1))`<br>`choose(draw(1), SC(≤1))`<br>`choose(draw(1), CC(1))` | The player chooses one of the effects (later steps can test it with if=picked(n)) | Dewey the Ghostie, Fenrir, Muspell, Eir |
| `stride(self)` | STRIDE this card (the rules do it in the stride step) | Sebreeze, Merindol, Magum, Atmos, Madew, Blizza, Valancher, Cycloned, Megiddo, Maread, Negrosonger, Jumble Dragon, Big Obadiah, Obadiah, Cocytus Negative, Nightmist, Nightrose, Bartholomew, Dragut, Blueheart, Nightzeolla, Goauche, Immortal Galleon, Bad Bounty, Ultima, Tyr, Amaruda Aphross, Ishtar, Inanna, Pallas Athena, Doom Brace, Marduk, Vanargandr, Fenrir, Urth, Demeter, Jagdanarruga, Minerva, Muspell, Nasturtium, Clove |
| `stride-from-G(self)`<br>`stride-from-G(self, inherit=heart-triggers)` | STRIDE this card from the G zone onto VC (an ACT used from the G zone); it takes the vanguard's [Rest] state (and an attack in progress goes on with it); inherit=heart-triggers: it gets the Power and Critical its heart got from trigger effects this turn, until end of turn | Sebreeze, Marduk |
| `stride-cost-sb(#, filter=…)` | We may pay a Soul Blast of these cards instead of the discard as the cost of a normal stride (CONT; read by the stride rules, cont.ts) | Amaruda |
| `remove-G-zone(own, at=return-to-G)` | The whole G zone is removed from the game when this G unit returns (ultimate stride rule) | Megiddo, Ultima |
| `attack-hit-always(self)` | This unit's "when its attack hits" abilities activate even if the attack didn't hit (CONT; Bandit Rum) | - |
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
| `cant-attack-VC(self)` | This unit can't attack a vanguard (CONT; read by the attack rules, cont.ts) | Ningal |
| `attack-tax(CB(#), RC)` | Rear-guards can't attack a vanguard unless the cost is paid (CONT; Honoly) | Honoly |
| `lb-always(own-VC)`<br>`lb-always(own-VC, n=#)` | Our vanguard's Limit Break (n=: only its LBn abilities) is active at any damage (CONT; Brutal Shade, Mirror Angel) | Brutal Shade, Mirror Angel |
| `keyword(Sentinel)`<br>`keyword(Lord)`<br>`keyword(Restraint)`<br>`keyword(Resist)` | A keyword (Sentinel: deck limit and guard rules; Lord: can't attack while we have a unit of another clan; Restraint: can't attack; Resist: the opponent's effects can't choose this unit) | Dizmel, Sunny, Freddy the Ghostie, Gust Jinn, Cocytus "Яeverse", Nightmist, Reef Banshee, Seawall Banshee, Stormride Ghost Ship, Waterspout Djinn, Svalinn, Iwanagahime, Hel, Kibitsuhime, Fortuna, Justitia, Kushinada, Minerva, Himiko, Jotun, Angelica, Secret Elsie, Aegis, Yatagarasu, Metis, Rooibos, Framboise |
| `lb-change(own-VC, from=#, to=#, while=self-on-field)` | Choose one of our vanguard's Limit Break abilities: its LB number changes while this unit stays on the field (read by LB(n)) | Doxic |
| `cost-zero(own-VC, min-cost=CB(#)+SB(#), until=turn-end)` | Choose one of our vanguard's abilities with at least this cost: this turn its cost becomes 0 until it is next paid | Hyakko |
| `grant-player(opp-attack-tax(CB(#), RC, from=battle-#), until=opp-next-turn-end)`<br>`grant-player(trigger-all-units, until=turn-end)` | We (the player, not a unit) get an effect until the end of the turn or of the opponent's next turn (trigger-all-units: our trigger effects go to all of our units) | Honoly, Ultima |
| `deck-limit(#)` | A deck may have up to n copies of this card instead of 4 (deck building; Mike the Shipwright) | Mike the Shipwright |
| `all-clan(self)` | Counts as every clan for deck building | Ractome, Sebreeze, Dizmel, Merindol, Magum, Agleam, Scryew, Atmos, Colburn, Madew, Blizza, Valancher, Bluroon, Air Elemental Fwarlun, Twitterun, Doxic, Connell, Dogetts, Pokkur, Bobo, Bwah, Juge, Sunny, Tear, Bikkun, Hyakko, Gororo |
| `deck-to-damage(#)` | Put cards from the top of the deck into the damage zone face up (not a damage check) | Hazard Bob, Nega-keiopojisis, Pineapple Law |
| `damage-to-deck(#)` | Choose cards from the damage zone and return them to the deck (shuffle with shuffle(deck)) | Hazard Bob, Pineapple Law |
| `drive-again(#)` | Perform additional drive checks (during the drive step) | Fortuna |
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
| `own-front-RC` | All our rear-guards in the front row |
| `opp-front-RC` | All the opponent's rear-guards in the front row |
| `opp-unit` | One of the opponent's units (choose) |
| `opp-RC, n≤#` | The opponent's rear-guards (choose) |
| `attacker` | The opponent's unit attacking us (during their battle) |
| `own-attacked` | Our unit being attacked |
| `own-VC-attacked` | Our vanguard, if it's being attacked |
| `boosted` | The unit this card boosted (when it boosts, when that attack hits, or at the end of that battle) |
| `called` | The units this ability called |
| `powered` | The units an earlier step of this ability gave a stat change (power, shield, critical) |
| `powered-RC` | The rear-guards an earlier step of this ability gave a stat change |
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
| `name-is("…")`<br>`name-is("…" | "…")` | Is named exactly this (or one of these, split by \|) |
| `not-name("…")` | Doesn't have this word in its card name |
| `same-name` | The same card as the ability's source |
| `same-name-as-VC` | The same card name as our vanguard |
| `same-name-as-chosen` | The same card name as a unit an earlier step chose (choose-unit) |
| `name-on-own-RC` | The same card name as one of our rear-guards |
| `same-name-as-VC-unit` | The same card name as a unit on our VC (the vanguard or its Legion mate) |
| `not-same-name` | A different card name than the source |
| `normal-unit` | A normal unit (not a trigger or G card) |
| `trigger-unit` | A trigger unit |
| `heal` | A Heal trigger |
| `heal-trigger` | A Heal trigger |
| `not-G` | Not a G card (a unit card of the main deck) |
| `no-abilities` | Has no CONT, ACT or AUTO ability |
| `has-limit-break` | Has a Limit Break (LB) ability |
| `has-LB(#)` | Has a Limit Break n ability ("with LB4") |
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
| `one-name` | All chosen cards share one card name (set rule) |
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
