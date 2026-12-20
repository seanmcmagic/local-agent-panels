# Silent-observer test

Source: Razbuten, "What games are like for someone who doesn't play games" (he watched his non-gamer wife play 9 games
without helping).

## With a person
1. Pick someone who hasn't seen the build. A non-gamer finds the most; a casual player is fine.
2. Give them the device and the controller they'd really use. Say only "play".
3. Record the screen and their voice for 2–5 minutes. Don't answer questions; write each one down with the time.
4. Afterwards ask "what does each button do?" and "what were you trying to do at <time>?" Write their answers word for word.
5. Fill the log below, then map each wrong belief to a checklist item in SKILL.md §1.

## With a vision model (the cheap stand-in)
- Feed screenshots every ~1 s (or a short clip) and the controls the *player* would know: the pad's glyphs, nothing from the source.
- Each step, the model writes: what it sees, what it believes each visible thing is (friend / hazard / pickup / goal),
  where it thinks it should go, and which button it presses and why.
- The harness applies its button choice for the next step, so it really plays.
- Caveat: if the judge is the same model that wrote the game, it may know the design.
  Prefer a different model or strip all text that came from the build prompt.

## Log format
```
| t (s) | did | said / believed | true? | checklist item |
| 0:12 | walked left into wall | "is this the way?" | no, goal is right | 2 safe start / 9 guidance |
| 0:40 | avoided orb | "orbs hurt" | no, orbs are fuel | 3 read by motion / 12 pickup vs damage |
```
Pass for a first minute: no unanswered "where do I go?" longer than 10 s, every core verb used at least once without
prompting, and no wrong belief about what helps vs hurts.

## Known novice failures to look for (all seen in the study)
- A verb the level never forces is never found (run in Mario 1-1).
- "Press L3": no button carries that label, and novices don't know sticks click.
- Portal-style openers that explain move and pick up but never looking, so the camera never moves.
- HUD compass, waypoint and boss bar unnoticed; waypoints seen but not understood.
- Yellow-paint climbing language not read; reaching for real-looking handholds instead.
- A wrong lesson from an invisible cause (bumped a block, the mushroom went left, so "mushrooms always go left").
- A scripted event loses all tension once they learn nothing happens if they wait.
- Real-world plans the game refuses (push the barrel into the nest) disappoint.
