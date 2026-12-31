# Duskfly (working title)

A one-tap game for phones. No build step: open `index.html`. Every 12th lantern is golden, easier, and brings a new sky. From lantern 20 the flying ends and the way up is climbed by bug fights, which start in turns and can be let run in real time.

- `core.js`: the rules. `node --test core.test.cjs` checks that every lantern can be reached and how far players get.
- `game.js`: the flight on the screen, menus, and what is saved on the phone.
- `art.js`: the firefly, lanterns, forest, clouds and northern lights. All drawn by code, no picture files.
- `duel.js`: the rules of the bug fights and of a run of them: the fireflies' kits, the cards, what is found, saving. `node --test duel.test.cjs` checks them.
- `arena.js`, `bugs.js`: the fight on the screen and the paper bugs in it.
- `between.js`: the cards after a win, and the card that says something new was found.
- `pages.js`: the pages of what has been found and of past runs.
- `paper.js`: the cut paper of every page, button, letter and number, the title, the words over a flight, and the picture of a climb.
- `sound.js`: every sound, made from tones and noise. No sound files.
- `ads.js`: everything about ads. It shows stand-ins that pay nothing. A game website's own ad code goes here, and nowhere else.

Real players only: never tap your own live ads or ask others to. Ad companies close accounts for that.
