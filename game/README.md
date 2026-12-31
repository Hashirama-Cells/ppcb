# Duskfly (working title)

A one-tap game for phones. No build step: open `index.html`. Every 12th lantern is golden, easier, and brings a new sky.

- `core.js`: the rules. `node --test core.test.cjs` checks that every lantern can be reached and how far players get.
- `wild.js`: the rules from 67 points on: the sky is glass, powers, pairs of powers, trouble. All their words are here. `node --test wild.test.cjs` checks them (about two minutes).
- `glass.js`: how that looks and sounds: the flip, the cards, the row of powers, everything that breaks.
- `game.js`: the flight on the screen, menus, and what is saved on the phone.
- `art.js`: the firefly, lanterns, forest, clouds and northern lights. All drawn by code, no picture files.
- `paper.js`: the cut paper of every page, button, letter and number, the title, the words over a flight, and the picture of a climb.
- `sound.js`: every sound, made from tones and noise. No sound files.
- `ads.js`: everything about ads. It shows stand-ins that pay nothing. A game website's own ad code goes here, and nowhere else.

Real players only: never tap your own live ads or ask others to. Ad companies close accounts for that.
