# Duskfly (working title)

A one-tap game for phones. No build step: open `index.html`. Every 12th lantern is golden, easier, and brings a new sky.

- `core.js`: the rules. `node --test core.test.cjs` checks that every lantern can be reached and how far players get.
- `wild.js`: the cards. The first pick comes at lantern 5, then one about every 5 lanterns. Powers, pairs, trouble, each firefly's own kit, and the harder rules. All their words are here. `node --test wild.test.cjs` checks them, with stand-in players (about two and a half minutes).
- `book.js`: what stays between runs: new cards, ways to push luck about, rare twists, and the list of past runs. It never makes a number bigger. All the unlocks are one list at the top.
- `glass.js`: how the cards look and sound: the cards, the row of powers, everything that breaks, and the rare sky of glass.
- `pages.js`: the book on the screen: what is found, hints for the rest, and past runs.
- `game.js`: the flight on the screen, menus, and what is saved on the phone. A flight is written down as it goes, so closing the app loses nothing.
- `art.js`: the firefly, lanterns, forest, clouds and northern lights. All drawn by code, no picture files.
- `paper.js`: the cut paper of every page, button, letter and number, the title, the words over a flight, and the picture of a climb.
- `sound.js`: every sound, made from tones and noise. No sound files.
- `ads.js`: everything about ads. It shows stand-ins that pay nothing. A game website's own ad code goes here, and nowhere else.

## How a run goes

- Tap to let go, catch the next lantern. Below lantern 20 three misses are forgiven, and each gives the light back.
- The first pick comes at lantern 5, then about every 5 lanterns. One power gets a crack and breaks instead of the firefly.
- Trouble can come from lantern 14 (moths), 22 (rocks), 30 (the magpie) and 36 (the moon). Bad Company brings moths at once.
- Powers stack without end. Bounces, lanterns flown through, turns and a rocket's reach stop at the second step; everything that breaks things keeps growing.

## What is kept

- The run is written at every tap, landing and card, when the app is put away, and every two seconds. The title then says "Tap to go on".
- A lost run is removed before anything else happens, so closing the app cannot undo a loss. "New run" asks a second time, then gives the old run up and lists it.
- A kept run with cards this version does not know, or with parts missing, is dropped.
- A second chance comes once per run, for a chosen ad. A break ad follows every 6th lost run, never during one.
- Old saves load. The first time, they get the finds their distance and number of runs have already earned.

Real players only: never tap your own live ads or ask others to. Ad companies close accounts for that.
