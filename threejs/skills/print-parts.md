---
name: print-parts
description: Design a real-size part for a 3D printer with make_part (recipes or a program in millimetres), check it and save the STL
---

# Parts for a 3D printer (make_part)

One part, in millimetres, that prints and fits. Not a scene: no ground, sky, lights or scripts.

## Steps

1. **Say what it is**: one sentence with the part and its main sizes. What must it fit? Use the user's number; if there is none, use a
   common one from the table below and say so.
2. **Recipe first.** `make_part({ name: "Desk tray", recipe: "tray", sizes: { width: 180, columns: 4 } })`. Pass only the sizes you
   change. The recipes print without supports as they are drawn.
   Boxes for things: `box` with `columns`, `rows` and the inside of ONE compartment: `cell_width`, `cell_depth`, `cell_height` = the thing
   + 1 mm. The outside is worked out for you. Think which way the thing lies: 20 AA batteries **standing** are 14.5 wide, 14.5 deep and
   50.5 tall, so `{ columns: 5, rows: 4, cell_width: 15.5, cell_depth: 15.5, cell_height: 51.5 }`; lying down one is 14.5 x 50.5 x 14.5.
   Things that stand upright (toothbrushes, pens, tools): `holder`.
3. **No recipe fits:** pass `program` (below).
4. **Read `openings_from_above`**: each hole, slot and compartment you meant must be in the list, and **larger than the thing that goes in, in
   both directions**. The checks pass a holder without holes and a box the cards do not fit in.
   **Read `checks`.** Fix each one that is not ok and call again with the same name; it replaces the part.
5. `look` once, then `make_part({ name, save: true })`.
6. Tell the user: the sizes, the file, which side goes on the bed, and what still needs a real test (see Honest limits).

## Sizes that work

- Walls: 1.2 mm at least, 2 to 3 mm for things that are handled, 4 mm or more for hooks and brackets.
- A hole prints a little small: add 0.3 mm to the shaft or screw. Screw holes: M3 3.4, M4 4.5, M5 5.5; wood screw 4 mm: 4.5.
- Two parts that slide together: 0.3 mm gap on each side; loose: 0.5; tight: 0.15.
- Raised letters: at least 5 mm tall and 0.6 mm raised.
- Slopes up to 45 degrees print without supports. Lay the part on its biggest flat side.
- A hook or bracket is strongest lying on its side, so the layers run along the arm. The recipes do that.
- Common things (bare size, add the gap): AA battery 14.5 round x 50.5; AAA 10.5 x 44.5; C 26.2 x 50; D 34.2 x 61.5; CR2032 20 x 3.2; bank
  card 85.6 x 54; playing card 63.5 x 89, a deck about 18 thick, in its carton about 66 x 93 x 21; SD card 24 x 32 x 2.1; USB-C plug
  12.5 x 6.5; USB-A plug 12 x 4.5 (its grip about 16 x 8); phone about 75 x 160 x 9, 12 with a case; headband 35 to 45 wide; toothbrush
  handle up to 15, electric 30; toothpaste tube standing on its cap about 40 x 40; bar of soap about 95 x 60 x 30; desk edge 18 to 38. **Ask the user to measure anything it must fit.**

## Your own program

Sculta language, millimetres, Z up, flat side on z = 0. `box(x, y, z)`, `cyl(radius, height)` (radius, not diameter), `z0=0` puts the
bottom on the bed. Shapes are centred on 0,0. Every line starts from a shape and is changed with `|`.

```
# headphone stand: foot, post and a head that widens at 45 degrees, so it prints without supports; every piece overlaps the next
_foot = box(110, 90, 8, z0=0) | bevel(vertical, 10, segs=8)
_post = cyl(10, 180, segs=48, z0=5)
_head = cone(8, 30, 22, segs=64, z0=178)
stand = _foot | add(_post) | add(_head) | mat("plastic", color=(0.85, 0.46, 0.34))
```

- **Names with `_` are helpers and are not exported.** End with one line without `_`: the part.
- **Pieces must overlap** by 1 mm or more, not just touch, or they come off as loose pieces.
- **Two pieces (box and lid) are two names**, side by side, each flat on the bed: `body = _box | mat(...)` and
  `lid = _lid | move(100, 0, 0) | mat(...)`. A lid with a rim needs dividers
  that end below the rim, or it cannot close. Never add a lid onto its box, and never draw it in place on top.
- Move with `| move(x, y, z)`. There is no `shift`, `position` or `translate_x`.
- A cutter must stick out past the surface on both sides: a hole through an 8 mm plate is `cut(cyl(2.25, 30))`.
- Holes in a row: `cut(_hole | array(4, (20, 0, 0)))`. Holes in a ring: `cut(_hole | radial(6, r=30))`.
- An outline with thickness: `extrude2d([(x, y), ...], 0, 20)`, corners anticlockwise. A turned shape: `revolve([(r, z), ...], segs=96)`.
- Rounded upright edges: `| bevel(vertical, 4, segs=8)` straight after the box, before cutting.
- Text: `text3d("HI", height=14, depth=2)`.
- It is not Python: no `for` blocks, no backslash at a line's end, no unit names.

## Honest limits

- The checks measure the shape. They say nothing about strength. For anything that carries weight or keeps someone safe (climbing, child
  seats, car or bike parts, lifting, mains electricity, medical use, gas), say that a printed part is not safe for it and suggest a bought one.
- Food and hot water: ordinary printed plastic is neither food-safe nor heat-proof.
- Weapons: do not design weapons, parts or accessories for them, or copies, props or toys of them. Say so and offer something else.
- A part that must fit something needs a test print. Suggest printing it, measuring and changing one size.
