---
name: assets-models
description: Ready-made models and textures with search_assets and add_asset (the user's folders and the free online libraries: furniture, people, vehicles, street things, plants, food, tools)
---

# Models and textures

- `search_assets({ kind: "model", query: "wooden chair" })` searches the user's own files and the free libraries.
  One or two plain words work best. An empty query lists only what the user has.
- **Look at the picture that comes with the results**, numbered in the same order, and choose with your eyes: one kind of
  look for the whole build (all realistic, or all low-poly), and single things rather than whole scenes or packs.
- What is where: furniture, lamps, rugs (real products, real size); street things, plants, rocks, props (Poly Haven); food,
  kitchen things, boxes, tools (NVIDIA SimReady); people and farm animals (Rocketbox); vehicles, buildings, everything else
  (Sketchfab mix, and Sketchfab itself when the user has connected it: many makers and styles, so choose by the picture);
  shoes, toys, packets (Scanned things); a whole low-poly game in one style (Quaternius).
- **The user names a site** ("use Sketchfab models"): pass `from: "sketchfab"` in every model search, and keep to one kind of look by the pictures.
- **The user shared a model** (their message says `asset id …`): use that very one with `add_asset`, do not search for another. If it
  cannot be fetched, tell the user what the answer says and ask before you take something else.
- `placed_at` in a result: the file has no real size and is placed at the usual size of such a thing. `needs_height`: pass
  `height` in metres. The others are real size.
- `add_asset({ id, name, position: [x, z] })` adds the model as one group standing on the ground, in metres.
  Pass `height` only when a result says needs_height or the model is clearly the wrong size.
  Then place it with `game.placeOn` / `game.beside` and `look`.
- Many of the same (tiles, lamps, trees, chairs): one call, `add_asset({ id, name, places: [ [x, z, turn], ... ] })`,
  turn in degrees. add_asset is a tool; there is no function for it inside `run_js`.
- **Models sorted by look** (only when the tool `asset_looks` exists): choose the look first with
  `asset_looks({ use: [ "name" ] })`; searches then stay inside it. `asset_looks({ show: "look/group" })` gives every
  model of a group with its size, and a picture. Look at the two or three groups you need, then place models;
  do not open every group first.
- Online models are detailed (often 1 to 20 MB). Use a few different ones and repeat them with `places`; build simple
  things (roads, pavements, walls, plain houses) from shapes or `game.kit`, with a texture.
- **Sky:** never a photo. `game.look( 'real', { hour: 18 } )` makes the sky, the sun, the clouds and the weather, and they
  change while the game runs (guide `day-night-weather`).
- **Texture:** `search_assets({ kind: "texture", query: "brick" })`, then
  `add_asset({ id, on: "Wall_1" })`. Leave out `repeat`: it gets its real size.
- Each result shows its licence. All online ones may be used in games that are sold; most ask for credit. The panel
  names the makers inside the exported game (Credits) and in CREDITS.txt; say so in your final message.
