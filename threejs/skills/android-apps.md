---
name: android-apps
description: Turn the open game into an Android app and put it on the user's phone or tablet - when to do it, what to check first, the android tool.
---
# Android apps

Only when the user asks for an app, an APK, or the game on their phone or tablet.

## Before you build
1. The game is in saved scripts and plays without errors (`game {action: "playtest"}`).
2. It plays with a **gamepad**: input comes from `game.actions()`, and `game {action: "controls"}` passes.
3. Every screen works with the pad: start, pause, win and lose have real `<button>`s in `game.ui`, or say "Press Enter to start".
4. The game needs no internet. The app has no network access; the export already holds everything.
5. HUD text is at least 20 px and not in the outer 3% of the screen.

## The tool
```
android { action: "build", title: "Coin Ball" }                       // about 10 seconds
android { action: "devices" }                                          // is a phone or tablet connected?
android { action: "install", title: "Coin Ball", device: "tablet" }    // phone, tablet or all; starts the game
```
- Same title = the same app is updated and its saves stay. A new title = a second app.
- After you change the game: build again, then install again.
- `orientation: "portrait"` only for a game made for a tall screen.
- "No tablet is connected", "unauthorized" or "in use": you cannot fix it. Tell the user what it says and stop.
- Say what really happened: "built" and "installed" are different things.

On the device Back is Escape, holding Back leaves the game, and `localStorage` saves stay.
