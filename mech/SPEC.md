# EQUAL & OPPOSITE

Working title. Two small free jam games already use it; "Kickback" was the other idea, but several shop games have it. The owner picks the final name.

**One line:** three-a-side fights between walking machines whose guns are too big for them. Every shot throws the shooter as hard as it hits the target. You win by breaking parts off and throwing machines onto their backs.

**How to read the marks.** [T] = run in the lead's simulation of exactly these numbers. [C] = calculated from the formula only. [U] = decided here, never tried; check it early.

---

## 1. Scope of the first playable

- One arena (THE LIDO), 3 v 3 against bots, 3:00 on the clock or first team to 12 wrecks. First-ever fight is shorter: first to 3.
- Garage: 3 chassis, 4 guns, 3 gadgets. Two gun slots: **ROOF** and **BELLY**, both on the centre line. 3 x 4 x 4 x 3 = 144 builds, every one behaves differently.
- 19 named tricks, a trick book, rivals who learn them. Three bot levels.
- One HTML page, saved progress in localStorage (wrap in try/catch, must play without it). No shop, no ads, no accounts.
- Why centre-line guns [T]: with guns on the sides the recoil jump flips the crab onto its back every time and one shot turns it 52 degrees. On the centre line it lands upright and turns 0.

### Files (all under `mech/`)
```
src/sim/   laws.js  bends.js  parts.js  legs.js  sim.js  tricks.js  bots.js  arena.js     builder A
src/game/  main.js  view.js  input.js  camera.js  hud.js  garage.js  sound.js  save.js     builder B
test/      *.mjs (Node, no screen)                                                         builder A
build.mjs  esbuild -> dist/index.html, one file, wasm inlined
```
three 0.188.0, @dimforge/rapier3d-compat 0.21.0. `src/sim` never imports three, DOM, Date or Math.random.

---

## 2. Laws

SI units, y up, step 1/60 s, gravity 9.81, `numSolverIterations = 4`, ground friction 0.7. All constants live in `laws.js` (true ones) or `bends.js` (bent ones). No dice anywhere: same state and same input give the same result.

**L1 Kick equals shove.** `J = m v`. The slug's momentum goes backwards into the shooter at the muzzle's slot, forwards into the target at the hit point (`applyImpulseAtPoint`). Coil guns, so no powder gas. The slug also inherits the shooter's velocity.

**L2 Bite.** `P[mm] = 100 (v sqrt(m) / (2400 D^0.75))^(1/0.7)`, m kg, v m/s, D bore in dm. Along the plate normal `Pn = P cos(a)^1.4`.
- `Pn > T`: goes IN. Share left `s = 1 - (T/Pn)^1.4`. Inside energy = E s, plate energy = E (1-s). Slug ends there. Impulse = m (v - v sqrt(s)).
- not in, a > 45 deg: GLANCE. Sideways speed kept times `max(0, 1 - 0.25 vn/vt)`, normal speed becomes -0.1 vn. Slug flies on. Impulse = m (v_in - v_out).
- not in, a <= 45 deg: STOP. All energy into the plate, all momentum into the target.

| Gun | slug | bore | speed | energy | shove | bite (70 % shot) | mass | reload | heat |
|---|---|---|---|---|---|---|---|---|---|
| BREAKER | 110 kg | 240 mm | 210 | 2.43 MJ | 23.1 kN s | 35 (21) mm | 700 kg | 2.2 s | 12 C |
| NEEDLE | 1 kg | 35 mm | 800 | 320 kJ | 0.8 | 64 mm | 350 kg | 1.0 s | 1.6 C |
| SPRAY | 0.1 kg | 20 mm | 800 | 32 kJ | 0.08 | 23 mm | 400 kg | 0.07 s | 0.16 C |
| MORTAR | 14 kg | 120 mm | 60 | 5 kg TNT | blast | 3 mm | 500 kg | 2.2 s | 0.1 C |

Breaker charge: TAP = 70 % speed at once (70 % shove, 49 % heat). HOLD 0.6 s = full. The foe's charge is always visible and audible.

**L3 Falling.** Nothing is scripted. Legs push only, 0 to `strength x weight / 4` each, sideways at most friction x load. DOWN = tilted past 60 deg. The leg code in section 12 is part of this spec; copy it, do not rewrite it. Small changes there move every number below.

**L4 Heat.** `C dT/dt = losses - UA (T-25)`, C = 200 kJ/K. Loss per shot = muzzle energy x (1 + 0.0039 (T-25)). UA in kW/K: stilt 9, crab 10, slab 13; x (1 + 0.04 speed) x (1 + 2 wet); x 0.3 without radiator. At 110 C guns lock, at 70 C they return. Crab [C]: breaker + needle held down lock after 13 s dry, 22 s bathing; needle + spray after 146 s; needle alone never (62 C). Back from 110 to 70: 12.7 s dry, 6.4 bathing, 36 without radiator.

**L5 Water.** Lift = 1000 g x wet volume x 0.75. Drag = 0.5 x 1000 x 1.05 x A x v^2. wet = drowned share of the hull box. In the basin a standing machine is dry, a crouching one 38 to 47 % wet and 21 to 29 % lighter [T].

**L6 Blast.** Impulse per area, W kg TNT, r m to the nearest point of the hull box: air `950 W^(1/3) (r/W^(1/3))^-1.4`, r/W^(1/3) at least 0.4. In water, when the target is more than 30 % wet: `0.5 x 5760 W^(1/3) min(W^(1/3)/r, 2.5)^0.89`. Times facing hull area, applied halfway between nearest point and centre of mass. Mortar shell [C]: 3442, 739, 280 Pa s at 1, 3, 6 m; wet 7938, 2986 at 1, 3 m. On a crab [T]: 8.9 kN s at 1 m, 3.3 at 3 m; wet 37.8 and 13.1. Blast does no joule damage; above 740 Pa s (within 3 m) with the burst behind the machine it tears the radiator [U]. (Air fit and Cole's water law are from memory; do not quote them as science to players.)

**L7 Weight comes off.** Plate mass = area x thickness x 7.85. Lost plate = lost mass, moved centre of mass, both handled by Rapier through the colliders.

**L8 Loose things are real.** A slug that meets a loose body gives it its momentum (Breaker clamped so no body exceeds 30 m/s) and stops. Steel glances slugs (T = 400 mm), concrete always stops them.

### bends.js (the only place where truth is bent)
| name | value | truth it bends |
|---|---|---|
| daze | 2.0 s | legs could start pushing sooner |
| getUp | couple up to 1.5 weight x half stance, +0.5 per s after 4 s | nobody stays down |
| toughGun, toughLeg | 450 kJ, 450 kJ (max 300 per slug on a leg) | real steel takes far more |
| toughRadiator | 500 kJ | same |
| toughPlate | 9 kJ per kg of plate | same |
| core | stilt 3.6, crab 2.25, slab 1.45 MJ | same; the more plate a hull carries, the smaller the core's own shell |
| passThrough | a slug that enters front, side, rear or hip leaves at most 345 kJ (breaker), 132 (needle), 65.5 (spray), a shell 180. Belly and roof: no limit | keeps chip damage low and a fallen machine in danger |
| behindWall | a wall between burst and machine leaves 0.3 of the blast, and the radiator is safe | the way round decides it |
| stump | a cracked leg still carries 12 kN | nobody is stuck |
| shallow | 0.5 on the water shock | shallow basin vents upward |
| firstFoe | from his first fall on: core 0.05 MJ, first fight only. Before it a normal stilt who loses no gun and no leg | he always gets to show the lesson, and then one tap ends him |
| friendly | friends shove friends but do no joule damage [U; tests had it on] | mercy |
| fresh | no damage for the first 1.0 s after return | mercy |

---

## 3. Machines

Hull box half sizes in m. Colliders on one rigid body: hull, 4 plates, 2 guns, pelvis (half x .8, .15, z .8 at y = -hy - .1, carries the leg mass). Four leg boxes (.16 half, hip to ground) are sensors: only slugs see them.

| | STILT | CRAB (starter) | SLAB |
|---|---|---|---|
| total mass with breaker + needle | 5.1 t | 8.3 t | 13.6 t |
| hull / legs kg | 2200 / 900 | 2700 / 1600 | 4200 / 2600 |
| half x, y, z | .8 .6 .8 | 1.15 .6 1.25 | 1.4 .75 1.6 |
| foot x, z | 1.6 1.6 | 1.3 1.3 | 1.25 1.3 |
| stand / crouch / max leg | 1.6 .85 2.15 | 1.7 .85 2.2 | 1.6 .85 2.1 |
| strength (x weight) | 3.6 | 3.3 | 2.7 |
| top speed | 10 | 8 | 5.5 m/s |
| plates mm front/side/rear | 30/14/8 | 55/30/14 | 75/36/18 |
| plate kg front/each side/rear | 452/211/121 | 1192/706/303 | 2473/1356/593 |
| full speed in / stop in [T] | 2.0 s / 11.8 m | 1.8 s / 8.3 m | 1.3 s / 4.3 m |

Slots: ROOF at y = +hy + .35, BELLY at y = -hy - .5, both x = 0, z = .1; gun box half .28 .28 .9. Roof gun aims +40 to -50 deg, belly gun +20 to -90. Both turn 60 deg either side of the hull. Roof guns shoot over cover and tip you; belly guns are steady, low and can fire at your own feet.

**What each gun does to each face** (energy inside when square, widest angle that still goes in) [C]:
needle: crab front 61 kJ to 27 deg, side 209 to 55, rear 281 to 71; slab front never, side 177 to 49. Breaker: crab and slab front never, crab side 440 to 26, rear 1742 to 59, slab rear 1454 to 52, stilt front 440 to 26. Spray: only stilt sides and rears, legs, guns.

### Breaking
| part | armour | breaks at | what is lost, for good until the next return |
|---|---|---|---|
| gun | 8 mm | 450 kJ (inside + half of plate energy). 2 needles or 1 breaker | that button goes dark; the gun lies on the ground, loose, 350 to 700 kg |
| leg | 10 mm | 450 kJ, max 300 per slug | the shin falls off, 12 kN stump; three legs shift under the gap and the machine limps |
| plate | itself | 9 kJ/kg of plate energy: crab front 5 breakers, side 3 to 4; a rear is pierced long before it falls off | its weight and cover; 5 mm of skin stays |
| radiator | behind rear plate | 500 kJ in through the rear, or blast | cooling x 0.3, steady steam |
| core | hip 25 mm; belly and roof 10 mm; hull behind lost plates 5 mm | see bends | wreck: hull stays as cover 4 s, then bursts into 5 pieces |

A breaker into a belly leaves 2.0 MJ: one ends a stilt almost, one plus anything ends a crab. That is why knocking down matters.

**Taking a gun back.** With an empty slot, crouch within 3.2 m of any loose gun for 0.8 s: it clamps in, whole. Any gun, anyone's [T with bots]. If a machine has no gun for 6 s, the crane drops a NEEDLE 6 m from it [U].

### Gadgets (one)
- **GYRO** +160 kg on the hull. 14 kN m until 6 kN m s are stored, drains on the ground. A stilt can then fire a full roof breaker standing; a crab's slanted jumps land upright [T].
- **TANK** +60 kg. Two squirts, each boils 5 kg of water and takes 64 C [C].
- **BOLTS** +30 kg. Blows all plates off at 12 m/s, each kicks you back equally. A crab front plate carries 14.3 kN s, slab 29.7: it shoves a crab at 5.5 m by 0.3 and 1.2 m [T]. You are then 2.9 t lighter with no armour.

Default builds: crab = roof BREAKER, belly NEEDLE, TANK. Stilt = roof SPRAY, belly BREAKER, GYRO. Slab = roof MORTAR, belly BREAKER, TANK. Stilt opens after fight 1, slab after fight 2, all guns and gadgets from the start.

### Shape of the balance (crab unless said) [T]. Push = a full breaker, 23.1 kN s, on the upper hull
| situation | result |
|---|---|
| one full hit, standing, walking, running or crouching | slides 0.6 to 1 m, stays up |
| fires own full roof breaker | stays up. Stilt without gyro or crouch: FALLS |
| hit within 0.35 s after firing its own full roof breaker | FALLS. Stilt: also within 0.3 s after a full belly shot |
| same but crouched, or fired from the belly | stays up |
| front plate gone, two full hits together | FALLS |
| front and a side plate gone, own full roof breaker | FALLS. Crouched or 70 %: stays up |
| cracked leg, two full hits within 0.75 s coming from the bad leg's side | FALLS |
| slab, any of these | stays up from a good stance; in bot fights it still fell now and then when already off balance. Flank it or strip it |
| getting up from any pose, whole or with a leg and two plates gone, 240 drops | always; median 4 s from a 4 m drop, slowest 6.5 s |

---

## 4. Tricks

`tricks.js` keeps a ledger per machine: the last 12 impulses `{t, by: own|foe|friend|blast|bolt, J vector, size, slot, who, up, airborne}` plus, per slug, the list of things it touched `{machine|steel|ground, result}`. A trick is a test on that ledger, never on a button. up = y of the hull's up axis. "Big" = 8 kN s or more. Each trick can fire once per event.

| # | name | the ledger says | the sentence | counter |
|---|---|---|---|---|
| 1 | BACK FOOT | foe goes down; a big hit by me landed 0 to 0.5 s after his own big roof shot | His own gun was already pushing him over. You finished the job. | crouch before you fire, or tap |
| 2 | KICK HOP | feet clear the ground by 1.2 m more than a full leg reaches, and an own big shot aimed below 60 deg is in the last 1.6 s | The gun throws you up as hard as it throws the slug down. | shoot him in the air or as he lands |
| 3 | CATCH | big foe hit, then own big shot while up < 0.95, then up > 0.98 within 1.6 s without going down | You fired the way you were falling, and the kick stood you up. | bait the gun out, then hit |
| 4 | FLOOR KICK | own big shot into the ground while down, standing within 1.6 s | The ground took the slug and pushed you back. | stand at his belly side and wait |
| 5 | DIAMOND | 2 slugs in 4 s glance or stop on my plate though they would have gone in square | A slanted plate is thicker along the slug's path. | walk round him; shoot legs and guns |
| 6 | CAROM | a needle or breaker slug glances off one machine and goes into another | Only the push into the plate is lost. The rest flies on. | do not queue behind a friend |
| 7 | SKIPPER | glances off the ground, then goes into a foe | At a flat angle the floor takes only the downward speed. | hop, or keep a crate in front |
| 8 | THE BEND | 4 or more glances on steel wall, then hits a foe | At a shallow angle the steel only turns the slug, so it keeps over half its speed. | leave the wall; it works both ways |
| 9 | TOP-HEAVY | a foe whose plate I broke falls by his own big shot, no hit from anyone in 1.6 s | Less weight below, same kick above. | crouch, or tap |
| 10 | ONE-TWO | foe goes down; 2 big hits within 0.5 s, at least one mine | The second push came before his feet caught the first. | crouch; keep the bad leg away |
| 11 | COLD BATH | crouched in the basin, 30 C lost within 6 s | Water takes heat away far faster than air. | trick 12 |
| 12 | DEPTH CHARGE | my shell shoves a wet foe with 20 kN s or more | Water hardly squeezes, so it passes the blast on. | bathe two seconds, not five |
| 13 | CLAY PIGEON | foe hit big while airborne, then goes down | In the air nothing holds him. | hop behind cover |
| 14 | BOLT LEAP | plates bolted off, then KICK HOP above 2.5 m within 8 s | Same push, half the weight. | any gun goes through him now |
| 15 | GEYSER | crouched in the water, thrown up by the own shell in the pool | Water hardly squeezes, so your own shell lifts you. | DEPTH CHARGE him while he crouches |
| 16 | HAMSTRING | a foe falls while walking on two legs or fewer, and I took at least one of them | Two legs cannot hold up what four carried. | crouch and walk; low down two are enough |
| 17 | POT PRESS | two or more of my shells shove a foe hard while he lies or gets up | The next shove came before his legs carried again. | come up crouched |
| 18 | LOW GUARD | two big hits in one crouch, and he still stands | Low weight on wide feet: the push has a short lever. | he is slow; go round behind him |
| 19 | RECOIL RUN | fires big shots backwards while running and gets well above his own top speed | The kick pushed the way you were already running. | his guns are empty now; chase him |

Two legs gone: a machine whose nose or side then lies on the floor and stops it (its hull carries more than a quarter of the weight for 0.8 s) sinks onto the good legs for 5 s and crawls.

How high and how far [T]: crab from a crouch, legs only 0.5 m; belly breaker 0.1, 0.2, 0.3, 0.4, 0.6 s after letting go: 1.0, 2.2, 2.1, 1.8, 1.3 m; tapped 1.5; bolts off 3.3; bolts, breaker and own shell 5.5. Stilt best 3.7, slab 1.2. Running crab: 9 m long instead of 6, lands upright when fired straight down. Aimed 30 deg off straight down, crab and stilt fall on landing. With the GYRO the crab lands well; the stilt still falls. CATCH: survives over 100 kN s instead of 66; belly gun makes it worse (56). FLOOR KICK with the roof gun: crab up in 0.8 s instead of 2.5, slab 1.4 instead of 2.7; with the belly gun slower than legs, so only the roof gun offers it. THE BEND: needle keeps 59 to 64 % of its speed over a 90 deg bend and still bites 30 to 34 mm. DIAMOND: nothing from a needle gets into a crab turned 27 to 35 deg, a slab at 0 to 41; the stilt has no such angle.

**Do tricks win?** [T, same machines and same aim on both sides, bots, final numbers] A team that waits for the foe's kick, crouches when aimed at, finishes the fallen and aims high, against a team that just fires: 40 matches, 25 won, 10 lost, 5 even; knockdowns 214 to 41, wrecks 702 to 671. So the habits throw many more machines down and win more often than not, but the lead in wrecks is small. One habit alone gave little. A person should gain more than a bot by choosing the moment; nobody has shown that yet. If tricks feel worthless on the phone, lower `passThrough` before anything else: it weakens chip damage and leaves the fallen machine as exposed as before.

**First time a trick is done by the player:** time runs at 0.35 for 0.6 s (picture and sim together, input kept), the sign drops in with name and sentence for 2.2 s, then goes into the book. Later: name only, small, 0.7 s, no slow time. If two happen together show the rarer, queue nothing.

A new trick that no test fits (own hull higher than 1.5 x the best row above, or a foe down without hit, own shot or slope) is written to a local log with its ledger. No card yet.

### How rivals learn
- Six standing rivals, each a painted number and an animal sign, never a person's name. Three of them are the foes of a fight. Each has `book: {trick: skill 0..1}`, at most 3 tricks, and `counters`.
- After a fight: among this fight's foes, the one hurt most (joules + 1 MJ per knockdown) by one of the player's tricks learns that trick at skill 0.3. If he already has it, he learns its counter instead. At most one lesson per fight.
- He is always among the foes of the next fight, brings the parts the trick needs (`equip`), goes for the player with it at the first honest chance, with the tell 0.3 s longer and a chalk mark of the trick on his hull. When he tries it in sight of the player, a small sign says the trick and "has it from you", worked or not.
- Skill grows 0.2 per success. It sets timing error `0.25 s x (1 - skill)` and aim error `+0.03 rad x (1 - skill)`. No other bonus, ever.
- A full book drops the trick that failed most. Lost fights in a row (2) make rivals forget one lesson.

---

## 5. Bots

Same inputs as the player, same laws. Think every 0.4 to 0.7 s, steer every step.
Common: target = nearest standing foe; keep 13 m; circle with random side changes; push away from anyone within 5.5 m; turn from walls; keep 3.5 m off the ledges of the basin; no gun -> nearest loose gun and crouch on it; lead the target; do not fire through walls; on a stilt always tap a breaker in either slot unless crouched (except the scripted first foe). Bot stilts carry the GYRO. Those two cut stilt self-falls from 17 to 2 a match [T].

| | GREEN | REGULAR | ACE |
|---|---|---|---|
| aim error (random, rad) | .045 | .025 | .015 |
| reload x | 1.5 | 1.15 | 1.0 |
| heat | fires until locked, stands still and steams | stops at 93 C | stops at 93 C, bathes above 88 C |
| own breaker | always full, off balance too: often falls by itself | taps when front plate is gone, up < .95 or fewer than 3 feet down | same |
| foe charging at him | nothing | crouches | crouches. CATCH only when up < .9 and turning faster than 0.7 rad/s; earlier it wastes shots [T] |
| full breaker | when loaded | when loaded | holds a charged one up to 1 s more, but only if the foe is no slab, stands uncrouched and his own roof breaker is ready within 0.9 s; lets go at a weak moment: foe fired roof breaker < 0.3 s ago, up < .9, airborne, or hit < 0.2 s ago. (Holding blindly for 3 s lost 3 to 11 [T].) |
| fallen foe | ignores | turns to him if within 10 m | same, aims at the belly |
| aim point | middle | middle | .35 m above the middle with the breaker |
| learned tricks | none | 1 | all in his book |

[T] Regular against green: 14 won, 1 lost, 7 even. Ace against regular with mixed builds: 10 won, 3 lost, 3 even; but the better aim and faster fire alone gave 12, 3 and 5. So today the ladder comes from aim and speed, and the tricks give an ace his character, not his strength.
Player's team mates: as good as the weakest foe, one step better after a lost fight; so without the player his side loses. Foes: fight 1 green; then the mix follows the last 5 results (win rate above 60 %: one step up for one foe; below 40 %: one down).

---

## 6. Arena: THE LIDO

A drained open-air swimming bath by the sea. x to the sides 60 m, z 40 m. Teams start at x = -26 and +26, z = -9, 0, 9.
- **Basin** middle, 20 x 16 m, 1.6 m deep, water at y = -0.15. East and west: 6 m slopes of 15 deg. North and south: a sheer 1.6 m edge. Water only counts inside the basin.
- **Four concrete blocks** 3 x 5 m at (-14, 9), (14, -9) 3 m high and (-14, -9), (14, 9) 2 m high. Concrete stops slugs.
- **Perch:** a 1.5 m high deck 6 x 4 m against the north wall. Legs clear 0.5 m, so only a KICK HOP reaches it [U].
- **Two bends:** quarter circles of polished steel, radius 9 m, 15 flat pieces each, 5 m high, in the corners (+x, -z) and (-x, +z). A concrete block stands at one end of each. Outer walls between them: concrete.
- Floor of the bath surround: tile over steel (slugs skip). 24 loose crates, half size .25 to .55 m, 400 kg x half size.
- Colliders of the outer walls reach 14 m up; draw them 4 m high with a net above.
- **Nobody is ever lost:** outside the walls, below y = -5, above 40 m or not a number -> back at the own end, no wreck counted, event `rescued`. Not moving more than 0.5 m in 6 s while the stick is pushed: same.
- At most 46 loose bodies; oldest go first, guns last.

---

## 7. Touch controls

Two thumbs. The left thumb owns the legs, the right thumb the guns, because the best tricks need both at once.

| control | place portrait (390 x 844) | place landscape (844 x 390) | does |
|---|---|---|---|
| STICK | anywhere in the left half, floating, radius 56 px | same | walk, relative to the camera. After lifting, the last direction holds 0.5 s |
| LEGS, 84 px | centre 62 px from left, 250 from bottom | 62 from left, 215 from bottom | hold = crouch (speed x .4), let go = spring if held 0.15 s, tap = small hop. Usable while running |
| ROOF, 92 px | 62 from right, 215 from bottom | 62 from right, 190 from bottom | tap = shot at once, hold = charge, let go = fire |
| BELLY, 92 px | 158 from right, 160 from bottom | 165 from right, 130 from bottom | same |
| GADGET, 60 px | 50 from right, 312 from bottom | 175 from right, 235 from bottom | tap |

All distances add the safe-area inset. NEEDLE and SPRAY fire while held. Hit areas are 12 px larger than drawn. Multi-touch by pointer id; `pointercancel` = let go without firing. Keyboard for testing: WASD, Space, J, K, L.

**Aim ladder.** Press a gun and slide the thumb; five rungs 30 px apart light up beside it, each with a picture, not a word: **TOP** (+30 px), **BODY** (0), **LEGS** (-30), **DECK** 4 m short of him (-60), **MY FEET** (-90, belly gun only). Sideways: 40 px = next target that way; beyond that the aim swings up to 60 deg off the target for shots along walls. Sliding 70 px up cancels. Portrait and landscape alike: from BELLY's centre there are 130 px below it, enough.

While a gun is held the view shows: the slug path with up to 8 bounces, a **chevron** on the target (solid = goes in, bent = glances, flat = stops; the real formula via `sim.preview`), and a **kick arrow** on your own machine, long as the shove.

**Hull angle needs no button.** The hull faces the target. When you walk across his line it turns 31 deg x min(1, |angle between walk and target| / 45 deg) toward the walk (nothing when walking straight away). So walking slantwise makes the DIAMOND by itself [U for feel].

**When things are urgent the buttons change, never the layout.** Down: ROOF shows FLOOR KICK, any tap fires a full shot into the ground. Tilting outward past 10 deg with a loaded roof breaker: ROOF pulses, a tap dumps full charge the way you fall. Foe's roof breaker fires at you or near you: his ring turns white for 0.35 s, the moment for BACK FOOT.

**HUD:** clock and two scores at the top, one heat bar on the lower edge of the screen (blue, orange, white; words never), reload as a ring round each gun button. No damage numbers. Damage is what is missing on the machine.

---

## 8. Camera

Behind and above your machine on the line to the target, not behind the hull. Portrait: vertical field 62 deg, 15 m back, 9 m up, looks at a point 42 % of the way to the target, at most 6 m ahead. Landscape: 46 deg, 14 back, 6.5 up, 50 %. Yaw follows at most 120 deg/s, position with a 0.18 s spring. Rolls with 15 % of your hull's tilt. When down: 20 % closer and lower over 0.3 s. Airborne: 3 m further back. Walls between camera and machine fade out, and the eye may stand behind the outer wall, so the picture there is the same as in the middle. Shake = 4 px per 10 kN s on you, at most 14, gone in 0.25 s. Setting: shake off.

---

## 9. What happens, exactly

Freezes stop the picture AND the simulation (skip steps), so nothing is lost. Never two within 0.4 s.

| moment | picture | sound (all WebAudio) | time |
|---|---|---|---|
| your shot | muzzle ring in the slug's colour, dust ring at the feet, hull rocks (real) | noise burst 60 ms + sine drop 160 to 45 Hz, longer with more shove | - |
| goes in | black hole with orange rim (max 24 decals), sparks out of the far side | short crack + dull 90 Hz thud | freeze 30 ms on breaker |
| stops | plate flashes, enamel chips fly, crack lines grow in 3 steps at 33, 66, 90 % | deep bell 110 to 180 Hz, lower for heavier plates | freeze 45 ms on breaker |
| glances | long bright line, slug seen flying on | rising whine 900 to 2400 Hz | - |
| part breaks | the real body flies off, torn orange edge stays, enamel shower 14 bits | tearing noise 0.25 s, then real clangs at each landing over 1 m/s | freeze 70 ms, vibrate 25 ms |
| machine falls | dust ring, feet kick in the air, belly lamp blinks red | all sound low-passed 0.4 s, then a 40 Hz boom at contact | time 0.5 for 0.25 s if the player did or suffered it |
| gets up | knees dig in, hull shudders | hydraulic rise | - |
| guns lock | white steam from the back, barrels white-hot fading | kettle whistle, clicks of cooling metal | - |
| wreck | light from inside 0.35 s, then hull bursts into 5 of its own pieces, core lamp rolls away | sucked-in noise, boom 35 Hz, rain of bits | freeze 90 ms, time 0.6 for 0.4 s when yours |
| you are wrecked | camera stays on the wreck, then 4 s ride down on the crane with the arena in view; you may swap the build for one saved build | wind, chain | back in at 4 s |

Vibration: own full breaker 12 ms, part lost 25, down 40. Setting: off. Sound starts on the first touch.

---

## 10. Look

**Enamel at the seaside.** Machines look like chipped enamel pots with sea-animal bodies, not army kit: fat glossy curves, rolled dark rims, cream inside. Under the enamel is raw red-brown iron, so every hit writes on the machine. The bath is pale and sunlit so the machines carry all the colour.

| use | colour |
|---|---|
| tiles, concrete | salt #F2E9DA, shade #D9C6B2 |
| water | #1FA79F, foam #E9FBF4 |
| steel bends | plum #5A2A55, highlight #E7A6C8 |
| sky | #FFD9A0 to #F7A48B |
| your side | cobalt #1E4ED8, rims #0F2466 |
| other side | tangerine #FF6B1A, rims #7A2408 |
| inside, bare iron | cream #FFF4DC, iron #7B3326 |
| heat | #FFE58A to #FF4B1F |
| trick signs | sun #FFD23F on ink #1B1430 |

Side is also shown by shape for colour-blind players: yours wear round lamps, theirs square ones.
Outlines from 20 m must differ: STILT = shore bird, tall thin legs, small round hull. CRAB = wide, legs out, two eye lamps. SLAB = turtle, dome over the feet. Guns are cream with a coloured mouth: breaker a fat bell, needle a long spine, spray a cluster of pipes, mortar a pot.
**Lettering:** Shrikhand for the title and trick names, Barlow Semi Condensed 600 for everything else (Google Fonts, fallback system-ui). Trick names appear on an enamel sign with two screws that swings in on one screw. Smallest text 14 px.

**Drawing budget:** under 120 calls, 150k triangles, shadows included. One InstancedMesh per part shape (hull, front, side, rear plate per chassis; upper leg, lower leg, foot; 4 guns; crate), instance colour = side and damage; loose parts are the same instances. Arena merged into 4 meshes. One directional shadow map 1024, only machines and blocks. One particle InstancedMesh of 300 quads, one tracer mesh. Machines about 6k triangles each. Pixel ratio at most 2, drop to 1.5 then 1.25 when frames take over 20 ms for 2 s. Interpolate between the last two sim states.
**Legs in the picture:** the sim gives four foot points and loads. Two-bone knees reach to planted feet; a foot lifts and steps when it is 0.45 m from its sim point, at most two at once, 0.18 s, 0.35 m high. Slugs hit the sim's leg boxes, so keep the drawn leg within 0.25 m of them.

---

## 11. Flow

Title is the garage: your machine on wet tiles, big button FIGHT. One tap = fight, no menus between.
**Garage:** machine in the middle, turn by drag. Five spots on it (roof, belly, chassis, gadget, paint); tap one, swipe to change, change is instant. Two bars only, SHOVE and BITE, for the touched gun, plus a floor drawing: the feet and the balance point. Button **TRY IT** fires your roof gun once and then hits you with one breaker, live, so a stilt that will fall over falls over here. Three saved builds. Nothing is sold.
**Start:** horn, six machines drop from cranes, legs squash. Playing 1.2 s after the tap.
**End:** horn at 3:00 or 12 wrecks; even score = next wreck wins, at most 20 s. Slow 1 s, then one screen: WON or LOST, score, replay of your best trick (last 4 s of inputs from a state copy), which rival learned what from you, and one large FIGHT button. GARAGE small.
**Pause:** on hidden page or the small button; no confirm boxes.

### First 60 seconds of a new player
0:00 Page opens straight into fight 1, no title wait beyond loading, no text. Player: crab, roof BREAKER, belly NEEDLE.
0:02 A hand shows the stick on the left. Nothing else until he moves 3 m or 4 s pass.
0:05 First foe, a STILT with a full ROOF breaker, stands 18 m ahead, alone, facing slightly past him. It carries nothing in the belly slot (bend `firstFoe`). It charges, fires, and by L1 and L3 falls on its back within a second, belly toward the player [T: 4 of 4 angles]. Its belly lamp blinks.
0:07 ROOF pulses. One tap goes through the belly and leaves about 0.7 MJ [T], which is his whole core. First wreck normally before 0:20. If the player does nothing, he gets up after 3.6 s and does it again.
0:20 Two green crabs and his two friends arrive. LEGS button appears with a hand: hold when a ring round a foe grows.
0:35 MY FEET rung and the rest of the ladder stay unmentioned.
First to 3 wrecks, about a minute. End screen: one line, FIGHT. The second fight is the normal one. If no KICK HOP was seen after 3 fights, a rival does one in plain view near the player.

---

## 12. Leg code (part of the spec, copy as is)

`M` = machine: `b` body, `c` chassis row, `W.mu` friction, `vdes` wanted velocity, `wdes` wanted turn rate (clamp(3 x yaw error, -2, 2)), `crouch`, `jumping` (set to 0.4 on spring), `leg[i]` 1 or `12e3 / (strength x m x G / 4)`. Start: `L0 = stand`, `vref`, `foot`, `H` zero vectors, `down = lean = contacts = 0`. Leg i: x sign = i & 1, z sign = i & 2. Vector helpers `add(a, b, s=1)`, `sub`, `mul`, `dot`, `len`, `norm`, `cross`, `rot(q, v)`, `clamp`, `V(x, y, z)`. `DT` = 1/60, `G` = 9.81. Crouching also multiplies `vdes` by 0.4.

```js
const limp = M => { let x = 0, z = 0; for (let i = 0; i < 4; i++) if (M.leg[i] < 1) { x += i & 1 ? 1 : -1; z += i & 2 ? 1 : -1; }
  return V(clamp(x, -1, 1) * .2 * M.c.foot[0], 0, clamp(z, -1, 1) * .2 * M.c.foot[1]); };   // three good legs step under the gap
const hipOf = (M, i) => { const s = 1 + .4 * clamp((M.c.stand - M.L0) / (M.c.stand - M.c.crouch), 0, 1), k = M.b.localCom(), lp = limp(M);
  return V((i & 1 ? 1 : -1) * M.c.foot[0] * s + .8 * k.x + lp.x, -M.c.half.y, (i & 2 ? 1 : -1) * M.c.foot[1] * s + .8 * k.z + lp.z); };
export function legs(M) {
  const { b, c, W } = M, m = b.mass(), q = b.rotation(), u = rot(q, V(0, 1, 0)), v = b.linvel(), com = b.worldCom(); M.m = m;
  M.jumping = Math.max(0, M.jumping - DT);
  const target = M.jumping > 0 ? c.max : M.crouch ? c.crouch : c.stand;
  M.L0 += clamp(target - M.L0, M.jumping > 0 ? -9 : -4 * DT, M.jumping > 0 ? 9 : 4 * DT);
  if (M.gyro) { const w = b.angvel(), e = cross(u, V(0, 1, 0)), want = V(e.x * 30e3 - w.x * 14e3, 0, e.z * 30e3 - w.z * 14e3), n = len(want);
    const t = mul(want, Math.min(1, 14e3 / (n || 1)) * DT), H = sub(M.H, t);                 // 14 kN m of torque, 6 kN m s of store
    if (len(H) < 6e3 || len(H) < len(M.H)) { M.H = H; b.applyTorqueImpulse(t, true); }
    if (M.contacts > 2) M.H = mul(M.H, 1 - .5 * DT); }
  if (u.y < .5) M.down += DT; else if (u.y > .8) M.down = 0;                                  // DOWN means tilted past 60 deg
  if (u.y < .88 && u.y >= .5 && len(b.angvel()) < .5) M.lean += DT; else if (u.y > .93 || u.y < .5) M.lean = 0;
  if (M.lean > .6) { const ax = norm(cross(u, V(0, 1, 0))), lim = (1 + Math.min(M.lean, 4) * .5) * m * G * c.foot[0];   // resting on a hull corner
    b.applyTorqueImpulse(mul(ax, clamp((1.2 - dot(b.angvel(), ax)) * m * 8 * (1 + M.lean), -lim, lim) * DT), true); }
  M.contacts = 0; M.load = 0;
  if (M.down > .4) {
    if (M.down > BEND.daze) { const ax = cross(u, V(0, 1, 0)), s = len(ax) || 1, a = s < .05 ? V(0, 0, 1) : mul(ax, 1 / s);
      const lim = (1.5 + Math.max(0, M.down - 4) * .5) * m * G * Math.max(c.half.x, c.foot[0]) * 1.1;
      const want = clamp((1.8 - dot(b.angvel(), a)) * m * 8 * (1 + Math.max(0, M.down - 3)), -lim, lim);
      b.applyTorqueImpulse(mul(a, want * DT), true); }
    if (u.y < .75) return; }
  // the pilot computer: the stick may change the wanted speed by 5 m/s2 only, and never ask for more than 2.5 m/s away from the real speed
  const e = sub(V(M.vdes.x, 0, M.vdes.z), M.vref), l = len(e), a = 5 * DT;
  M.vref = l > a ? add(M.vref, e, a / l) : V(M.vdes.x, 0, M.vdes.z);
  const gap = sub(V(v.x, 0, v.z), M.vref), gl = len(gap); if (gl > 2.5) M.vref = add(M.vref, gap, (gl - 2.5) / gl);
  // step to catch yourself: the feet run toward where the body is falling
  let o = mul(sub(V(v.x, 0, v.z), M.vref), .42); const reach = .7 * c.stand * .5, L = len(o); if (L > reach) o = mul(o, reach / L);
  const d = sub(o, M.foot), dl = len(d), stepv = 4 * DT; M.foot = dl > stepv ? add(M.foot, d, stepv / dl) : o;
  const k = m * G / .12 / 4, cd = .7 * 2 * Math.sqrt(k * m / 4), Fm = c.strength * m * G / 4, dn = mul(u, -1), hits = [], rays = [];
  for (let i = 0; i < 4; i++) { const hip = add(add(b.translation(), rot(q, hipOf(M, i))), M.foot);
    const h = W.w.castRayAndGetNormal(new R.Ray(add(hip, u, .3), dn), c.max + .3, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, b);
    if (h) rays.push({ i, l: h.timeOfImpact - .3, P: add(hip, dn, h.timeOfImpact - .3), n: h.normal }); }
  // knees even out the ground, so the hull stays level on slopes and rubble
  let g = 0; for (const h of rays) g += h.P.y / rays.length;
  M.gy = M.gy == null || M.airborne ? g : M.gy + clamp(g - M.gy, -2.5 * DT, 2.5 * DT); M.airborne = !rays.length;
  for (const { i, l, P, n } of rays) { const rest = Math.max(.35, M.L0 + clamp(M.gy - P.y, -c.stand, .5)), vp = b.velocityAtPoint(P);
    let F = l > rest + .12 ? 0 : k * (rest + .12 - l) - cd * dot(vp, n);
    F = clamp(F, 0, Fm * M.leg[i]); M.load += F; if (F > 0) hits.push({ P, F, n, vp }); }      // legs push, never pull
  M.contacts = hits.length;
  // never push sideways harder than the stance can carry, nor harder than friction
  const hc = Math.max(.8, com.y - (b.translation().y - c.half.y - M.L0)), amax = .6 * G * (Math.min(...c.foot) + len(M.foot)) / hc * (M.crouch ? 1.6 : 1);
  for (const h of hits) { const r = sub(h.P, com), want = add(M.vref, cross(V(0, M.wdes, 0), r));
    let f = mul(sub(want, h.vp), m / hits.length / .15); f = sub(f, mul(h.n, dot(f, h.n)));
    const lim = Math.min(W.mu * h.F, amax * m / hits.length), fl = len(f); if (fl > lim) f = mul(f, lim / fl);
    b.applyImpulseAtPoint(mul(add(f, mul(h.n, h.F)), DT), h.P, true); }
}
```

---

## 13. Interface between simulation and game

```js
import { createSim } from './sim/sim.js';           // after await initPhysics()
const sim = createSim({ seed, arena: 'lido', limit: { time: 180, wrecks: 12 }, bends /* optional override, tests only */,
  machines: [{ id, team: 0|1, chassis, roof, belly, gadget, driver: 'player'|'green'|'regular'|'ace', book, script /* 'firstFoe' or null */ }] });
sim.step(inputs);            // exactly 1/60 s. inputs: { [id]: Input }, only for driver 'player'
sim.time; sim.over;          // null or { winner: 0|1|-1, wrecks: [n, n] }
sim.state;                   // see below, same objects reused every step: copy what you keep
sim.events;                  // array for this step, cleared by the next step
sim.preview(id, slot, aim);  // { path: [{x,y,z}], verdict: 'in'|'glance'|'stop'|'none', target: id|null, kick: {x,y,z} }
sim.save(); createSim.load(bytes);   // for the replay; Rapier snapshot + own fields
sim.hash();                  // number, for tests
sim.free();

Input = { move: {x, z} /* world, length 0..1 */, crouch: bool, gadget: bool /* edge */,
  roof: Trigger, belly: Trigger }
Trigger = { held: bool, cancel: bool, target: id|null, rung: 'top'|'body'|'legs'|'deck'|'feet', swing: rad }
// the sim sees held go false: under 0.6 s = 70 % shot, else full. Spring = crouch going false.

state.machines[i] = { id, team, chassis, alive, fresh, p, q, v, up, crouch, down, airborne, T, locked, wet, charge: [0..1, 0..1], reload: [0..1, 0..1],
  guns: [name|null, name|null], plates: {front, left, right, rear: 0..1 left, 0 = gone}, legs: [{foot: {x,y,z}, load, ok}], radiator: bool, core: 0..1, gadgetLeft, target, weakUntil }
state.loose[i] = { id, shape, from, p, q, hot }       state.slugs[i] = { id, gun, p, v }
```
Events (`type` plus `t`): `shot {id, slot, full, p, dir, J}`, `hit {slug, by, target, part, result, p, n, vel, J, inside, plate}`, `bounce {p, n, vel, on: 'steel'|'ground'}`, `break {id, part, looseId, by}`, `blast {p, wet, reach}`, `down {id, by, why}`, `up {id}`, `lock {id}`, `unlock {id}`, `gadget {id, kind}`, `mount {id, slot, gun}`, `clang {p, speed, mass}` (landing over 1 m/s, at most 6 a step), `trick {id, name, victim, first: false}`, `wreck {id, by, gun, part, down}`, `try {id, name, at}` (a rival goes for a trick), `return {id}`, `rescued {id}`, `over`.
The game decides freezes and slow time by calling `step` less often. It never writes into the state. Builder B can start with a stub that plays back a recorded list of states and events; builder A delivers that recording (one match, seed 1) first.

**Order inside a step:** inputs and bots -> water -> legs -> cooling -> triggers and shots -> fly slugs (ray per step, up to 8 bounces, start excluded from own body) -> `world.step()` -> rescue, returns, ledger, tricks. A collider made this step is seen by rays only after `world.step()`.

---

## 14. Tests that must pass (`node test/all.mjs`, under 60 s)

1. **Same seed, same hash** after 180 s, twice, with inputs from a file; and `save` then `load` gives the same hash 5 s later.
2. **Table in section 3** "Shape of the balance": every row as written (window rows within 0.1 s).
3. **Bite table**: the entries of section 3 within 1 deg and 2 %.
4. **Momentum**: shooter plus slug sum changes by less than 1 % over a shot in free air.
5. **Hop**: crab from a crouch, belly breaker at 0.2 s: 1.8 to 2.5 m and lands upright; legs only below 0.7; roof slot refuses MY FEET.
6. **Walk**: each chassis 120 s with wild stick reversals, crouches and hops among 60 crates: 0 falls whole; at most 6 with one cracked leg.
7. **Get up**: 40 random drops from 4 m per chassis, whole and hurt: all stand within 8 s.
8. **Heat**: lock and return times of L4 within 5 %.
9. **30 bot matches**, mixed builds: no not-a-number, `rescued` at most 1 in total, first break before 12 s on average, no quiet spell (no break, fall or wreck) over 20 s, 8 to 18 wrecks a side.
10. **Tricks**: a scripted positive and a near-miss negative for each of the 19; in bot matches no trick fires more than 8 times a match.
11. **Skill pays**: the skilled habit set against none, 40 mirrored matches: at least 21 won, more won than lost, and more than twice the knockdowns.
12. **No trick without counter**: for tricks 1, 2, 9, 10 the counter column, scripted, prevents the fall or lands the hit.
13. **Cost**: median step under 0.6 ms, 99 % under 2.5 ms on the build machine, repeated three times.
14. **Page** (Playwright, 390x844 and 844x390): loads without console errors, first wreck by a scripted thumb within 60 s, draw calls and triangles under budget from `renderer.info`, nothing under 44 px to touch, no overlap of the controls, no alert, plays with localStorage blocked and with sound blocked.
15. **Repairs**: `test/repairs.test.mjs`, one test for each thing testers broke.

---

## 15. Order of work

A: laws, parts, legs -> tests 2 to 7 -> recording for B -> damage, heat, water, bends -> bots -> tricks -> learning -> tests 1, 8 to 13.
B: view and camera on the recording -> input and ladder -> hits, breaks and sound -> HUD -> garage -> flow and first minute -> save -> test 14.
Join when bots fight. Then one evening only for feel: shot, stop, break, fall, in that order.
If time is short cut in this order: replay, BOLTS, THE BEND's preview bounces, SLAB. Never cut falling, breaking off, or BACK FOOT.

## 16. Left for later, on purpose

Other arenas and capture modes; online play; naming unknown tricks; cable winch and stomping (tested by two designers, never worked); torch and red-hot soft armour; ram gun; magnet feet (built and tried here: too little effect); side-mounted guns; slippery floor; crane hook; swinging or sliding cover; paint unlocks beyond colour; missions; ads and anything for sale; sound samples; accounts.

## 17. Known risks

- No person has played any of this. All proof is bots and scripted shots. Test BACK FOOT on a phone first: 0.35 s is tight. If too tight, widen the crab's window by narrowing `foot` (1.25 gives 0.6 s), not by a rule.
- Machines with green bots fall over a lot by themselves, 14 to 17 unforced falls a match over six machines (6 to 8 between regulars and aces). Good for a first fight, silly in the tenth.
- The slab can hardly be tipped. If it is dull, narrow its feet before touching anything else.
- Tricks help bots less than hoped (section 4). This is the promise of the game, so watch it first when people play.
- Glances, plate angles and loose guns are easy to see on a desk and hard on a small screen in the sun. Check with the brightness down.
