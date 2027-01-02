# Wild Fifty

A draft game with no dice. Five spins show five places with four animals each; you take one animal from
each place. Your team then fights ten rounds of five rivals, and the record (say 43-7) is yours to share.

- Everybody gets the same board. There is a new one every day, and 300 numbered ones.
- The whole plan (ground, weather, Giants) is shown before the first spin, and the same team always gets the same record.
- Every board can be won 50-0 with the one free change of place. No ad is ever needed for that.

It is a plain web page with no build step and no server: open `index.html` through any web server.

| File | What it does |
| --- | --- |
| animals.js | the 18 places, 113 animals and their powers |
| rules.js | makes a board and plays it; no drawing, no clock, no chance |
| seeds.js | for each board, which try was a good one. Made by `node tools/make-seeds.cjs`; run it again after any change to animals.js or rules.js |
| save.js | records, daily streak (one missed day a week is forgiven) |
| scenes.js, stage.js, ui.js, style.css, sound.js | pictures, fights, screens, sound |
| ads.js | a stand-in that shows "Test ad". Nothing is earned until a real ad service is connected here |

## Ads

- A video, only if the player asks, for one more change of place.
- A break ad after every third run, at least two minutes apart, never in the first two runs and never during a draft or a fight.

## Checks

`node --test rules.test.cjs` checks the animals, each power, every numbered board and the daily ones, streaks and
damaged saves. `PART=1/4` (to `4/4`) runs a quarter of the long checks, so four can run side by side.
