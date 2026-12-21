---
name: errors
description: What common console and tool errors mean and the one fix for each (not defined, undefined reading, not a constructor, await, import, NaN)
---

# Errors: what they mean, what to do

`read_console` shows each kind of error with a `fix:` line. This is the same list with the reasons.
Fix the first error first; later ones are often caused by it.

| The message says | What happened | Do this |
|---|---|---|
| `x is not defined` | Each `run_js` call starts fresh. A variable from an earlier call is gone. | Get objects again with `byName("Name")`, or define the value in this call. Keep lasting state on `game` (`game.score = 0`). |
| `Cannot read properties of undefined (reading 'position')` | `byName` found nothing, usually a wrong name. | `get_scene`, copy the exact name. |
| `... is not a constructor` | That class is not in core three.js. | Load add-ons with `game.addon` (guide: `addons`). Never guess class names: check with `docs`. |
| `await is only valid ...` | `await` inside a normal callback. | Use it at the top of `run_js`, or make the function `async`. |
| `Failed to resolve module specifier` / `Failed to fetch dynamically imported module` | An import path that does not exist here. | Only `three` and `three/addons/...`. Nothing loads from the internet. |
| `setMeshoptDecoder`, loader errors | Loading model files by hand. | `search_assets` and `add_asset`. |
| `onFrame callback removed after an error` | An animation threw and was switched off. | Fix the error on that line, then run the script again. |
| `Maximum call stack size exceeded` | A function calls itself forever, or a parent was added to its own child. | Check loops and the order in `parent.add(child)`. |
| `x.toFixed is not a function` | A vector or object where you expected a number. | Use `v.x`, or `v.toArray()`. |
| `NaN`, `Computed radius is NaN` | A size or position is not a number. | Find the division by zero or the missing argument. |
| `AudioContext was not allowed to start` | Sound before the user clicked. | Not a bug. Use `play_sound` / `game.sfx`; it starts at the first click. |
| `context lost`, `Too many active WebGL contexts` | The graphics card ran out of room. | Fewer or smaller textures and objects; `perf_check`. |
| `Unexpected token`, `missing ) after argument list` | A typing mistake in the code. | Send shorter code; check brackets and quotes. |

## Habits that prevent most of them

- One job per `run_js` call, 30 lines or less. A long script hides which line failed.
- `print()` what you are about to use before using it.
- The same error twice means the idea is wrong, not the typing: read the message again and change the approach.
- No error but nothing on screen: guide `why-invisible`.
