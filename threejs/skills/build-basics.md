---
name: build-basics
description: Placing, sizing, stacking and grouping objects so things rest on each other instead of floating.
---
# Build basics

**Coordinates.** Metres, Y up, ground at y = 0. X runs left-right, Z toward the camera. Rotations are degrees.

**Shapes are centred on `position`.** A box of height h resting on the ground has y = h/2. To stack B on A:
`yB = topOfA + heightB/2`, where `topOfA = yA + heightA/2`. If unsure, pass `on_ground: true` (rests on y = 0) and
then move up with `modify_object`, or read `world_box` from `get_scene` / `inspect_object` (`max[1]` is the top).

| Shape | size | Bottom sits at |
|---|---|---|
| box | [w, h, d] | y - h/2 |
| sphere | [r] | y - r |
| cylinder / cone | [r, h] | y - h/2 |
| capsule | [r, length] | y - length/2 - r |
| plane | [w, d] | lies flat at y |
| torus | [r, tube] | stands upright; rotate [90,0,0] to lay it flat |

**Groups.** Make a `group` ("house_1"), then add parts with `parent: "house_1"`. Part positions are then
relative to the group, so moving or copying the group moves the whole thing. Build one, check it with
`look`, then repeat with new group positions.

**Names.** Unique and descriptive: `house_1_roof`, `tree_3_trunk`. A wrong name gives an error that lists the real names.

**Scale of things.** Door 2 m tall; person 1.75 m; table 0.75 m; house 5-8 m wide; tree 4-8 m; lighthouse 12-20 m.
`game.size('door')` gives the usual size of a thing (min, max, typical, in metres). `look` lists what is far off its real
size in `scale`, and `fix_scale: true` resizes it.

**No two surfaces in one place (they flicker).** A path, road, rug, pond or marking never lies at the same height as the
ground under it: put it 0.01 m higher (a plane on ground at y = 0 goes at y = 0.01), and each layer on top another
0.01 m. The same for posters, windows and stripes on a wall: 0.005 m off the face. Leave the camera's `near` and `far`
alone unless the scene needs more (never `far = 1e6` "to be safe"). `look` lists what flickers and can fix it
(`fix_flicker: true`).

**Never work out a height by hand.** On terraces, slopes and anything stacked, build the object and put it down with
`game.placeOn(obj)` (onto what is under it), `game.stack(roof, walls)`, `game.beside(boat, 'Dock_1', { on: 'Water' })`
or `game.scatter(make, { only: 'grass', avoid: [...] })` (guide `placement`). `look` lists what floats, is sunk, sits
under or inside something else or stands on the wrong surface, and `fix_placement: true` fixes the simple ones. Call
`look` after every stage.

**Order of work.** 1) ground, 2) big shapes, 3) details, 4) light, 5) `look`, 6) fix what looks wrong, 7) short reply.
Batch several `add_object` calls in one turn: it is faster.
