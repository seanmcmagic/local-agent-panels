---
name: sculta-props
description: Model one prop with make_prop (Sculta): curved, hollow or cut shapes such as hulls, lamps, furniture, mugs, machine parts
---

# Props with make_prop (Sculta)

`make_prop({ name, program })` runs a small modelling program and adds the result to the scene as one group.
Sculta is an optional program on this computer; this guide only shows when it is installed.

## When to use it

- Use it for shapes that boxes and cylinders in `run_js` do badly: hollow things (boat hull, mug, bathtub, pot),
  turned things (lamp, vase, bollard, bottle), cut-outs and holes, bent tubes, rounded edges.
- Do not use it for characters, terrain, water, whole buildings, or anything `game.kit` already has
  (house, tree, terrace, road, dock, boat, fence, lampPost, bench, well). Use the kit or `run_js` for those.

## Rules

1. **One prop per program, one call per prop.** A table with a mug on it is two calls: place the mug with `game.placeOn`.
2. **Real sizes in metres. Z is up inside the program**, and the prop stands on z = 0. In the scene it arrives the
   right way up: the group's origin is the middle of its base, at the scene origin.
3. **Every operation needs a shape piped into it.** Right: `leg = box(0.05, 0.05, 0.7) | mat("wood", color=(0.5, 0.3, 0.2))`.
   Wrong: `leg = mat("wood", ...)` or `top = bevel(top_rim, 0.01)` on their own: they have no shape to work on.
4. **To continue a line, start the next line with `|`.** Never end a line with a backslash.
5. **Every name without an underscore is exported.** Shapes you only cut with or add into another part must start
   with `_` (`_hole`, `_leg`), or they appear as loose pieces at the origin.
6. **It is not Python.** A helper function is one line with `=`: `def ring(w) = [(w, 0), (0, w), (-w, 0), (0, -w)]`.
   No colon, no `return`, no indented body, no `for` or `if` blocks (only list comprehensions).
7. **Give every argument the reference lists**, in its order: `cone(r_bottom, r_top, h)` needs all three,
   `cyl(r, h)`, `box(sx, sy, sz)`. If Sculta says an argument is missing, look the shape up in the reference below.
8. Give each exported part a material with `| mat("name", color=(r, g, b))`, colours 0 to 1.
9. Keep it light: 24 to 32 segments on round shapes, two to six exported parts.

After a success: read `size_m` in the result, place the group with `game.placeOn` / `game.beside` / `game.stack`,
then `look`. On an error the result is Sculta's own message with the line number: fix that line and call again.
If the result has `sculta_notes` about helper parts, rename those helpers with `_` and make the prop again.

## Worked examples (each one runs as written)

A mug, 9 cm tall. One exported part; body, hollow and handle are helpers.

```
_body = cyl(0.04, 0.09, z0=0)
_inside = cyl(0.034, 0.09, z0=0.006)
_handle = torus(0.025, 0.006, rot=(90, 0, 0), at=(0.045, 0, 0.045))
mug = _body | add(_handle) | cut(_inside)
  | bevel(top_rim, 0.002)
  | mat("glaze", color=(0.8, 0.1, 0.1), roughness=0.3)
```

A barrel planter, 0.6 m tall: a profile of (radius, height) points turned round the Z axis, then hollowed.

```
_profile = [(0, 0), (0.24, 0), (0.3, 0.3), (0.26, 0.6), (0, 0.6)]
barrel = revolve(_profile, segs=24)
  | cut(cyl(0.22, 0.5, z0=0.12))
  | mat("oak", color=(0.45, 0.3, 0.16), roughness=0.9)
soil = cyl(0.225, 0.08, z0=0.44) | mat("soil", color=(0.2, 0.13, 0.08))
```

A slatted seat with a back, 1.5 m wide (a list of shapes pipes as one shape; two materials, two parts).

```
_slat = box(1.5, 0.09, 0.03)
seat = [_slat | move(0, -0.15 + 0.1*i, 0.435) for i in range(4)]
  | add(_slat | rot(80, 0, 0) | move(0, 0.24, 0.62))
  | add(_slat | rot(80, 0, 0) | move(0, 0.26, 0.74))
  | mat("wood", color=(0.5, 0.32, 0.18), roughness=0.8)
_leg = box(0.05, 0.4, 0.42, z0=0) | add(box(0.05, 0.05, 0.4, at=(0, 0.25, 0.6)))
frame = _leg | move(0.6, 0, 0) | add(_leg | move(-0.6, 0, 0))
  | mat("iron", color=(0.12, 0.12, 0.13), metallic=0.8, roughness=0.5)
```

Notes that save a retry: `box` and `torus` are centred on their position, so `z0=0` puts a shape's bottom on the
ground; a cutting shape should poke a little past the surface it cuts; a hollow hull is an outer `loft` with a
slightly smaller inner `loft` cut out of it.

Sculta is a separate GPL-3.0-or-later program (github.com/wrong-nebula/sculta). It is not part of this panel;
the panel only runs it when you have installed it.
