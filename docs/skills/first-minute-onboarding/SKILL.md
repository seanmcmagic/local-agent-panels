---
name: first-minute-onboarding
description: Make a game teach itself in the first minute with no tutorial text, and test that it does with a silent observer (a non-gamer or a screen-only vision model) whose wrong beliefs get logged. Covers the per-verb "can't pass without it" gate, safe/dangerous read by motion, levels that teach even when the player guesses wrong, conditional prompts, silent repetition of key items, priming by NPCs, retry pain, and the novice traps (HUD corners nobody looks at, unlabeled buttons like L3, assumed mouse-look, a warning that doesn't match the punishment). Use when designing or reviewing the opening of any game, writing acceptance criteria for an agent-built game (any model, any harness), building a mobile-arcade entry, when someone says players "won't know what to do" or a playtester got lost, or before calling a game a product. Pairs with level-design (teach, then test) and game-ui-ux.
---

# First-minute onboarding

Agent-built games almost never get a tutorial, and a wall of control text is the worst kind anyway: a non-gamer forgot a
text-taught lock-on and remembered moves she discovered by mashing. So the opening level has to teach. This skill turns
four talks into a design checklist and a test. The builder's own "is this clear?" is an expert's read, so the test needs a fresh pair
of eyes.

## 1. Design checklist (put these in the build brief as acceptance criteria)
Each item can be checked in a harness. Label each check MEASURED once it has run.

1. **Verb on a dot first.** Task 1 of the plan is a grey shape with one verb that feels good; theme comes after, and must
   be justified *from* the verb (GMTK on Nintendo). Ask every new entry: "what's the new way to play?" Better graphics alone
   doesn't count.
2. **Safe start.** The player spawns off-centre, facing the way to go, with open space ahead and nothing moving for the
   first 3–5 s (Mario 1-1).
3. **Read by motion.** Every new hazard enters moving toward the player; every pickup idles with a bob and a pulse.
   In three.js that's a sine on `y` plus an emissive pulse.
4. **One gate per verb.** List the verbs in the input map. Each needs a beat that can't be passed without it, placed before
   any test of it. A verb that is never required doesn't exist for a novice (she never found run in 1-1).
5. **Teach even when the guess is wrong.** Shape the geometry so the "avoid it" and "ignore it" paths still touch the
   lesson (the 1-1 mushroom). In the harness, simulate both paths and check the pickup is still touched.
6. **Escalate to reveal hidden inputs.** Three obstacles, each needing a bit more of the hidden control (rising pipes
   teach hold-to-jump-higher). Use it for charge attacks and crouch-peek.
7. **Short retry.** Checkpoint within about 10–15 s of every first-encounter beat (the number is our guess). Retry pain is
   the top quit reason for non-gamers: instant retry, and an optional assist after N deaths.
8. **Prompts only when needed.** Show a prompt only if the player hasn't done the verb yet (A Short Hike's climbing sign).
   One prompt at a time, at the moment of need, as a **glyph of the pad in use**, never a button name.
   Nothing essential goes on a stick click.
9. **Guidance in the world, not the HUD.** Novices look at the centre of the screen. Use light, a companion, a trail or an
   NPC who visibly does the action (Short Hike's climbers' club fixed what dialogue didn't). When a waypoint first appears,
   walk the player to it once.
10. **Don't assume mouse-look.** In a first-person opener the first objective needs a turn: a sound or light behind the spawn.
11. **Signal = consequence.** If a path is wrong, block it physically or make the failure clearly about the path. An
    explosion warning followed by an enemy attack taught "too slow", not "wrong way".
12. **Never share a frame between a pickup and damage**, and pop a "+gold" on pickup. Otherwise the novice learns that gold hurts.
13. **Silent repetition for key items.** Place about 5 copies; picking one up removes the rest. The player feels they found it.
14. **Mark loops.** An area that loops back to the start reads as "I went the wrong way" unless it signals (a door
    opening from the far side, an unlock sound).
15. **Two audiences.** A skip route for repeat players and a hidden assist for first-timers (1-1's invisible block over the first pit).

**Put numbers on every criterion** so a harness can check it: seconds to first control, ms of input latency, prompt size
in px, hint length in words, fps on the target device, retry time. Mark each number GUESSED until measured. In the
2026-12-19 test the run without this skill was more numeric and easier to paste; keep the checklist's ideas *and* add the numbers.
**Say whether a gate blocks or penalises.** "Can't pass without it" can mean physically blocked or clearly penalised
(a racer's drift gate that slows you rather than stops you). State which, because an optional verb is still never found.

## 2. The silent-observer test
Read `references/silent-observer.md`. In short: someone who hasn't seen the game plays the first 2 minutes. Nobody
helps. A logger writes down every "where do I go?" and every stated belief ("I think the orbs hurt me"). The beliefs are
then compared with the design. The cheap stand-in is a vision model given only the screen (caveat: if it is the model that built
the game, it knows too much).

## 3. Output
For a design review: the 15 items as a pass / fail / n.a. table with one line of evidence each.
For a test: the belief log, a list of wrong beliefs mapped to checklist items, and the fix for each.

## Sources
Summarised in our own words from public videos (no transcript text copied): Razbuten, "What games are like for someone
who doesn't play games"; analyses of how Super Mario Bros. World 1-1 teaches without text; the A Short Hike postmortem
(GDC); Game Maker's Toolkit on Nintendo's "play first" design. The applications to agent-built games are INFERRED.
