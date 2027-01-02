# Spinwreck

Flick a spinning top across a workshop table and wreck what is on it. Hand-made levels. No luck anywhere:
the same flick does the same thing, every time, on every phone.

## What the player must feel

- **Skill only.** Nothing is random: no random layouts, drops, picks or shuffles, no runs that reset, no roguelike parts.
  Progress is kept for good.
- **Destruction.** Pots and glass burst, one hit sets off the next, the last break of a level gets a short slow moment.
- **New techniques.** Each world teaches one new move, and later levels combine them. Learning odd bounces is the fun.
- **One thumb, understood in five seconds.** Short levels, instant retry.

## Rules

- Table: 100 wide by 150 tall (world units), a high rim all round. The top starts on a chalk circle near the bottom.
- **Aim:** touch anywhere, drag back like a slingshot, let go. Direction is opposite the drag, strength is the drag length.
  Direction snaps to 240 steps (1.5 degrees) and strength to 12 notches, with a soft tick on each change, so a good flick can
  be learned and repeated. Dragging back to where you began cancels.
- A dotted line shows the first part of the path (about half a second of travel), computed by the real physics.
- The top loses speed and topples when slow; the shot ends when it and everything it moved is at rest (12 s at the very most).
- A level is cleared when **every pot and bottle** is broken. Broken things stay broken and moved stones stay put between
  shots; the top returns to the chalk circle.
- **3 shots per level.** Cleared with the 1st: 3 stars, 2nd: 2 stars, 3rd: 1 star. Out of shots: "Again" restarts at once.

## Moves, world by world (12 levels each)

1. **The Bench: bank shots.** Rim, wooden blocks, rubber bumpers, clay pots (break at a medium hit), glass bottles (break
   at a light hit).
2. **Curve: spin.** A three-way switch (left, straight, right) before the flick. A spinning top curves, and grips a wall
   so the bounce bends. Posts to curve round, narrow gaps, holes (a top in a hole ends the shot).
3. **Hop: one tap in flight.** The top leaps for about a third of a second over holes, low rails, stones and targets,
   and **stomps** whatever it lands on. Powder kegs (burst and break things near them, and set each other off), heavy stones
   (pushed stones break things and fall into holes), floor plates that open gates.

The last level of each world is a showpiece with a lot to smash.

## Physics (must be the same everywhere)

- Fixed step of 1/240 s, independent of the screen's frame rate. Rendering may interpolate.
- The simulation uses only + - * / and Math.sqrt on doubles. No trigonometry, no Math.random, no Date, no iteration over
  anything whose order can change. The 240 directions come from one table, rounded to 9 decimals, used by the game and the
  solver alike.
- Movers, if any, start when the shot starts. Nothing depends on wall-clock time or on when the player lets go.
- One file, `physics.js`, pure, usable by the page and by Node (`module.exports` when there is one).
- No tunneling at top speed.

## Proof that levels are fair (`tools/solve.cjs`)

A Node tool tries every input a player can make for one shot (240 directions x 12 strengths x spin where the world has it x
tap moment where it has hop) with the same `physics.js`, on all cores, and reports per level:

- how many single shots clear it, and what share of all inputs that is;
- **tolerance:** the best solving input's neighbours (one step of direction, strength, tap time) that also solve;
- whether clearing in three shots is much easier than in one.

Rules for a level to ship:
- at least one single-shot clear;
- the best solution has at least 3 solving neighbours in world 1 and at least 2 later (no pixel hunting);
- the first three levels are very forgiving;
- difficulty rises gently inside a world and each new move gets an easy first level;
- the move a world teaches is really needed there (a hop level cannot be cleared for three stars without hopping).

Each level stores its most forgiving solution. It powers "Show me", and a test replays all of them.

## Screens

- **First start:** straight into level 1 with a hand that shows the drag. No menu first.
- **Title:** name, a spinning top, Play, Levels, sound and music switches.
- **Level map:** three worlds of twelve, stars on each. A level opens when the one before it is cleared.
- **In a level:** level number, shots left as three small tops, restart, back. Spin switch at the bottom from world 2.
- **End card:** stars, Next (big), Again.

## Ads (stand-ins on the web, same shape as the Android app will use)

- A break ad after every 4th finished or failed level, at least 60 s apart, never during a shot, never at start, and none
  in the first 6 levels.
- Chosen by the player only: after 3 failed tries on a level, "Show me (watch an ad)" replays the stored solution as a
  see-through top, then the player tries. After 6, "Skip (watch an ad)".
- `ads.js` offers `Ads.levelEnded()`, `Ads.pause()`, `Ads.reward()`; nothing else in the game knows about ads.

## Coming back

- Stars open new painted tops (looks only; the physics is the same for all, so solutions always hold).
- **Daily trick:** one cleared level to clear in a single shot, picked by the day number (a rotation, not chance), with a
  count of days in a row.
- Saved in `localStorage` under `spinwreck-v1`, with a version number.

## Look and sound

- A night workshop: dark worn wood (a CC0 photo texture), an iron or brass rim, one warm lamp, soft shadows.
- Painted wooden tops with spin rings and a wobble before they fall. Terracotta pots, coloured glass, granite stones,
  banded kegs, rubber pucks, dark holes. Shards, dust and a little shake (none with reduced motion).
- Sound: CC0 recordings for breaks, knocks and the keg, a soft whirr that follows the top's speed, a quiet CC0 music loop.
  Sound and music switch off separately; everything stops when the page is hidden or during an ad.
- The name, art and levels are original. Nothing from other games. Every downloaded asset is CC0 and listed in
  `assets/CREDITS.md`.

## Tech

Plain HTML5 canvas and classic scripts, no build step, like `game/`. Files: `index.html`, `physics.js`, `levels.js`,
`render.js`, `ui.js`, `sound.js`, `ads.js`, `assets/`, `tools/`, `*.test.cjs`. Must run from a web server as a multi-file page
(everything by relative path, nothing from other hosts). Canvas at most 2x pixel density; smooth on a mid-range phone.
Sizes that must work: 320x568, 360x640, 390x844, 844x390.
