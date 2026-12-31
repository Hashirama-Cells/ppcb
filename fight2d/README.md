# Storm fight: a look test

Drawn bug-people fighting on top of one of Duskfly's lanterns while the storm gets sillier with height.
It plays itself; there are no controls for the fighting yet.

    python3 build.py          # -> dist/index.html, one file that works without internet

`art/` holds the finished pictures, sounds and traced movement. To redo them from the free sources in
`art/CREDITS.md`: `python3 tools/paint.py <folder with the textures and sky> art/` and
`python3 tools/bake.py Barbarian.glb art/motion.json`.
