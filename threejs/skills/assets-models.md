---
name: assets-models
description: Ready-made models, skies and textures with search_assets and add_asset (the user's folders and Poly Haven, CC0)
---

# Models, skies and textures

- `search_assets({ kind: "model", query: "wooden chair" })` searches the user's own files and Poly Haven.
  One to three plain words work best. An empty query lists only what the user has.
- `add_asset({ id, name, position: [x, z] })` adds the model as one group standing on the ground, in metres.
  Poly Haven models are real-world size; pass `height` only when a model is clearly the wrong size.
  Then place it with `game.placeOn` / `game.beside` and `look`.
- Poly Haven models are detailed (often 1 to 20 MB). Use a few as hero props; build simple things from shapes
  or `game.kit`.
- **Sky:** `search_assets({ kind: "hdri", query: "sunset" })`, then `add_asset({ id })`. It becomes the
  background and lights the scene, so lower your own lights if the picture is too bright.
- **Texture:** `search_assets({ kind: "texture", query: "brick" })`, then
  `add_asset({ id, on: "Wall_1", repeat: 3 })`.
- Each result shows its licence. Poly Haven is CC0: free for anything, no credit needed. Credits for assets
  that need one are written to CREDITS.txt for you; mention it in your final message when it happened.
