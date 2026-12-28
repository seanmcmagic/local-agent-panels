# Changelog

## 0.5.1 (2026-12-28)

- **Mature mode asks again after an update.** Until 0.4 you could turn it on for Character mode only. 0.5.0 made it one switch for the whole panel and took over that earlier yes without asking.
  Now such a setting counts as off, and a card asks once whether you want it for the whole panel. "Keep it off" is remembered. If you never turned it on, nothing changes.
  If you already said yes in 0.5.0, you are asked once more too.
- **The mature mode card is readable when you open it from Settings.** In 0.5.0 it had no styling unless Character mode had been opened first.

## 0.5.0 (2026-12-27)

- **Realistic people from a few words.** Ask for "a tired cook in his fifties" and one call, `game.realPerson( { name: 'Cook', sex: 'male', age: 54, clothes: 'cook', mood: 'tired' } )`, makes a whole
  dressed grown person: a new face, hair made of thousands of single hairs, hands, clothes and shoes. They breathe, blink and look about by themselves. Nothing to download, no account, no AI service: every face
  is worked out on your own PC in a second or two, and the same name always gives the same person.
- **Plain settings:** sex, age (18 to 95), build, height, ancestry or a mix of them, hair ("short grey", "blonde bob"), beard, twenty kinds of clothes in any colour, swimwear included, an apron, shoes, twelve moods. A wrong
  value says what it must be.
- **They walk and run on feet that stay where they are put:** `p.walk( [ [ 0, 3 ], [ 0, -3 ] ] )`, or set `p.speed` for a player you steer. `p.attach( 'HandR', torch )` puts things in their hands, on their head or back.
- **Arms do things:** hold a torch, carry a tray, hold a mug upright, point, raise a hand, wave, talk with the hands, hands on hips: `p.arms( 'wave' )`. What the hand holds stays level.
- **Light enough for a tablet:** hairs you cannot see from where you stand are not drawn. Ten people walk at 58 pictures a second on an Android tablet.
- **In exported games too,** in one file that works offline, with the credits and licences inside (about 25 MB more).
- **Long hair and bright colours:** shoulder-length and long hair that lies on the body, and pink, blue, purple, green and other bright colours by name.
- **Anime people on the same body:** `style: 'anime'` gives a drawn head and hair with the same clothes, poses and walk. Moods show on the drawn face too: eyes, brows, mouth and blush.
- **They sit, kneel, lie down and lean,** and change smoothly from one to the other: `p.sit( 0.45 )`, `p.kneel()`, `p.lie( 'back', 0.5 )`, `p.stand()`. `p.motion( 'sway' )` repeats a movement.
- **People together:** `game.realPerson.pair( a, b, 'embrace' )` places two people, poses them and puts their hands on each other: a hug, a kiss, side by side on a bench. `circle` makes a ring
  of three or more. They find the floor, bed or pool under them. `p.touch( 'right', other, 'shoulder' )` keeps a hand on somebody who moves, and `p.face( other )` turns the head to them.
- **A camera that finds them:** `game.realPerson.view()` gives a camera place that shows everybody, looks for a side without a wall in the way, and says when somebody is hidden or too far off.
- **A pool or hot tub:** `game.kit.pool( { at: [ 0, 0 ], w: 4, d: 3 } )` is sunk into the floor and brings the floor round it, so nothing covers the people in it.
- **Mature mode (18+) is now one switch for the whole panel,** in Settings. It was only in Character mode before. Still off by default and behind the same 18+ confirmation, with an 18+ mark at the top while it is on.
  It adds underwear, lingerie, undressed adults and intimate poses, movements and moods to `game.realPerson`; with it off, asking for one gives a plain message. While it is on, realistic people are 25 or older and drawn people get an adult face and head size. No likeness of a real person, no sharing
  to the gallery, chats are not saved, and your own pictures are not sent to the model.
- The size check no longer calls somebody who sits or lies down too small.
- Test runs first close test browsers that an earlier, interrupted run left open. Fifteen of them had made a local model about ten times slower.
- Not there yet: dresses, robes, hats (make one and attach it to the head), heels and jewellery. Bodies can pass through each other when people are close.
- The checks take a character as one thing and no longer look at its bones, and the guides for the Humanoit editor are only offered in Character mode.
- Made with [GNM Head](https://github.com/google/GNM) by Google (Apache License 2.0) and the body, skins and clothes of [MakeHuman](http://www.makehumancommunity.org) (CC0; one part from its community is CC-BY, see `vendor/makehuman/NOTICE.md`). Guide: `real-person`.

## 0.4.1 (2026-12-26)

- **The view no longer goes blank** when a script draws more copies of a thing than it made room for. The copies that fit are drawn, and the model is told which are missing and how to fix it.
- **Drawn people from one call:** `game.sculpt.person( {...} )` makes a whole figure in the style of an animated film: body, face, hair, clothes, coat, boots, and a walk and run whose feet
  stay where they are put. Older faces (`age`), moustaches and beards too. An apron that hangs over the legs. `p.walk( [ [ 0, 3 ], [ 0, -3 ] ] )` sends the person from place to place, and `game.sculpt.get( name )` finds them again in another script. Strong lamps do not burn the drawn colours out. Speed is in real metres a second at any height. Before this, models built people from tubes and balls. It works in exported games. Guide: `sculpt`.
- **Its parts for anything smooth:** `game.sculpt.skin`, `tube`, `drape`, `toon` and `ink` make animals, vases, creatures and cloth from a few cross-sections.
- **Settings that explain themselves:** a wrong value says what it must be, and a setting that does not exist is listed in the answer instead of being passed over in silence.
- **The portable app can be opened twice.** A second start used to delete the files of the copy that was already running. Each start now unpacks into its own folder.
- **Test runs close their browser.** The test tool could leave one running unseen, which slowed the PC down.

## 0.4.0 (2026-12-25)

- **Plan mode: questions first, inside the panel.** Before a big build (a game, a town, a whole place) the model asks what it needs to know, all in one card:
  what kind of place, what you do there, what matters most, what must not be in it, when it is finished. Answers to tap, with pictures of real models where the
  look is the question, or your own words. Then you read the plan and press **Build it**; until then nothing is built. "Just build it" skips the questions,
  the list button beside the chat box switches them off, and `/plan` asks for them for any request.
- **Real places:** ask for "downtown Los Angeles", or any spot on earth by its coordinates, and `real_place` builds its streets, pavements and houses from
  OpenStreetMap (through OpenFreeMap), with shop fronts, lit rooms behind the windows at night, and places for cars, trees, lamps and people. The fronts are made up,
  not photographed. The map's credit goes into every exported game. Guide: `real-places`.
- **Real shop names and where you are:** a real place has signs with the names of its real shops, cafes and theaters on the right walls, lit at night, and the
  screen says which street or corner the player is at. Names the map does not place clearly are left out. Downtown, Venice Beach and Hollywood start on a block with shops.
- **A main menu for every real place:** Play, How to play and Graphics in handwriting (Pacifico, inside the exported game), fitted to a phone screen and played with only a controller. Any game can have it: `game.shell( { font: 'pacifico', ... } )`.
- **Traffic:** `game.traffic()` fills the streets of a real place with moving cars, taxis and buses that stop at working traffic lights, keep to the right side of the road (left in London and Tokyo) and brake for the player. Headlights at night.
- **A script that fails is not kept.** It used to run again before every later one and made those fail too. The version before it comes back, and the message names the script at fault.
- **Short answers:** a value that holds a 3D model is told to the model in a few words. Watching `game.riding` once sent it a whole car, 220 MB, and ended the build.
- **Made once:** things that a game script creates are no longer doubled each time the scripts run again, nor in the exported game.
- **Sounds:** when the free sound site's daily allowance is used up, the model is told to leave the sound out, and the last check stops asking for one.
- **Sizes:** the size check leaves the parts of a finished model alone. The flap of a bin, named "door", was made as big as a house door.
- **One move at a time:** the same key pressed in two moves in a row counts twice.
- **Playtests can drive:** the move `{ "ride": "car" }` gets into the nearest vehicle and says how far it went, how fast, and what it ran into.
- **Get in and drive:** `game.rides()`. Walk up to any car, taxi or bus and press X (or E). Bicycles, scooters, skateboards, a helicopter, a small plane and a boat too, all with the same few buttons on a controller. Guide: `traffic-and-rides`.
- **See-through cars:** some uploads have their whole paint marked as glass. Such a model is made solid when it is added.
- **A last check before a real place is called done:** no player figure, a silent street, or people who could not be set up are handed back to the model once.
- **People stay on their feet:** characters with Unreal bone names whose bones are turned another way fell over when a recorded movement played. Movements are now fitted to them.
  Somebody put under a palm stands on the ground, not in its crown, and somebody without a sitting movement is no longer reported as sitting.
- **The camera of an exported game starts at the right height.** It could sit at the player's knees until the first Restart.
- **Recorded sounds go into exported games:** city noise, rain, birds: every loop that is on, and what a script starts with `game.sfx.play( id )`. They were left out before.
- **A look's name works in a search** (`from:` and the name of the folder), and a realistic build is no longer handed flat low-poly cars and trees.
- **A whole city to drive through:** a real place is now 2.4 km across, with its real streets, crossings and skyline, instead of 560 m. Traffic stays around the player, and what is too far away to see is not drawn. Where houses stand very close together, as in Tokyo, the area is smaller.
- **Real hills, the sea and landmarks:** the true land around a place stands on the horizon, wherever it is on Earth, and the sea where there is sea. In Los Angeles you also get the Hollywood Sign on its hill, the Chinese Theatre, the Capitol Records tower and the Venice sign, each at its real spot and built in simple shapes.
- **Houses with depth and streets that look used:** around the player, real places get window frames and sills, pillars and awnings on shop fronts, balconies, planters, posters, patches and covers in the road and some litter. It is built while you move and taken away behind you.
- **Lighter shade:** sunlight comes back from the house fronts across the street (`street_bounce` in `game.look( 'real' )`, 0 turns it off).
- **The Metro:** a real place with two or more stations on the map gets glass entrances on the pavement at the true spots, a platform under the ground, and trains to ride to the next real station. It comes with `game.rides()`. Every station looks the same inside and all of them are under the ground, also where the real one is not.
- **A city is saved as its map:** a saved scene or an exported game holds the streets and houses as map data and builds them when it opens, instead of every wall as text. In a real place only one MetaHuman fits, so that a game stays small enough for a phone.
- **At most four MetaHumans in a scene;** for a crowd the model is sent to the lighter Rocketbox people. Characters from films and games are left out of the model's own Sketchfab searches.
- **Black pictures and missing models:** a position with a number missing turned the whole picture black; a richly painted model among street lamps in the rain was not drawn at all.
- A Sketchfab model that comes without its colours is pointed out to the model, so it takes another one.
- **A look for every kind of game:** `game.look( 'real', { genre: 'horror' } )`, or `shooter`, `open_city`, `adventure`, `racing`, `cozy`. Haze, glow, grain, shade and colours that suit it; the hour and the weather stay yours.
- **Graphics from Low to Ultra:** the pause menu of a game with the realistic look has a Graphics button. It changes while you play, the clock and the weather go on, and an exported game remembers it.
  High is the look as it was. Low draws a smaller picture with simpler shadows for older graphics cards.
- **A real sea:** `game.ocean( { waves: 'rough' } )`, from calm to storm. Foam on the crests and along the shore, clear shallow water round islands. `game.float( boat )` lets anything ride the waves, with a wake behind it. Guide: `sea-and-ships`.
- **Things break:** `game.breakApart( crate )` cuts any model into pieces where it was hit: wood splinters, stone lumps, glass shards. Whole again at the next run. Guide: `break-apart`.
- **Graphics words are understood:** guide `graphics-words` says which call does what when you ask for ambient occlusion, Gerstner waves or volumetric fog, and what is not there yet.
- **Street lamps light up where you are:** every lamp glows, and the real lights walk along with the player.
- Changing the look again and again no longer fills the memory of the graphics card.
- **People who live in the scene:** one call, `game.people`, and they stroll round houses, stand and chat in groups, sit, notice the player and turn their heads,
  wave and greet, remember meeting you, step aside when you walk into them, and run for the nearest porch when it rains, then go back. In the panel and in
  exported games. Walking ways and roofs are read from the scene itself. A playtest reports what each person really did. Guide: `people`.
- **A playtest can walk up to somebody:** the move `{ "meet": "Anna" }` takes the player to a person, looks at them and says how they reacted.
- **A lamp post through a bench is noticed.** A "Park Bench" was taken for a park and a "Street Lamp" for a street, so nothing was said. Somebody who sits on a bench is no longer called stuck in it.
- **False alarms gone:** a first-person camera is recognised without being announced, painted lane lines are not called narrow roads, towers stay on their block when the
  pavement was planned as one big area, and a chat group put on two sides of a road meets on one of them.
- **A crowd no longer slows the model down.** Thirteen people from the free library took over 3 GB of graphics memory, and a model on the same 16 GB card fell from 260
  tokens a second to 4. People now load with only the face shapes for talking, blinking and smiling and with 1024 px pictures: same scene, 240 tokens a second.
- **Saved chats keep the code as the model wrote it.** Lines starting with `//` could come out as `<path>`, and a file path in a tool's answer could stop the save.
- An attachment for a build you dropped while its questions were open no longer goes along with the next chat.
- `game.after( 40, f )` does something 40 seconds into the game, again at every Play. `game.hud()` shows its numbers without `game.shell()` too.
  `game.animate( who, null, { to } )`, which froze people without a word, now says what to do instead.
- **Sketchfab inside the panel, live:** the Assets tab opens with models picked by Sketchfab and popular packs on itch.io, and every search asks both. Connect your own free
  Sketchfab account once to put its models in your scene. The maker, the licence and the link go with the model into your game. Models tagged NoAI are left out.
- **"Use Sketchfab models" does what it says:** name a site (Sketchfab, Poly Haven, Quaternius) and the model searches only there.
- **Mature mode no longer blinds the model:** it sees its own scene and shared objects again. Your own photos and pictures of people stay blocked. Sketchfab's 18+ models show only while mature mode is on.
- **Share with your agent:** one button puts a model and its picture into your next message. Up to four at once. When you press Send, the scene comes back so you can watch.
- **Assets tab:** about 18,500 free models with pictures, from Poly Haven, Amazon Berkeley Objects, NVIDIA SimReady, Google Scanned Objects, Quaternius, Microsoft Rocketbox and a Sketchfab mix. No account needed.
  Every model says what it may be used for. Add it to the scene, save it on your computer, or share it with the model. The model searches the same libraries.
- **Real models at real sizes without a library of your own:** search results come with a picture sheet and sizes, about a hundred hand-picked houses, cars, trees and street things come first,
  things without a real size get the usual one or ask for a height, and film models of millions of triangles are not offered.
  When you ask for something realistic, the model is reminded to look for real models before it builds houses from plain shapes.
- **Builds are not cut off while they get somewhere:** every new thing that is placed and every new script counts as progress, not only a ticked stage. A build stops after 30 steps
  that brought nothing new, and then offers a **Keep going** button. Road paint and ground no longer raise a false "wrong size" alarm.
- **Houses stay out of the road:** a real house is often longer than its plot, so it is set back until the road and the pavement of the layout are clear.
- **The start direction of a first-person game stays the same** every time you press Play, and in the exported game.
- **The free people can walk:** motion-capture clips are fitted to the Rocketbox people, and their own movements (standing, talking, sitting, phone) are searchable.
- **Credits inside exported games:** the makers of models, clips and sounds are listed behind a small Credits button.
- **Humanoit inside the desktop app:** Character mode shows the real Humanoit editor in the viewport area, in the panel's colours, instead of pictures of it.
  Edit by hand beside the chat; **Bring into scene** exports the character into the scene. The panel picks up Humanoit's copied connection line and your
  Projects folder by itself and reconnects on the next start (it never stores the one-time code). In a browser, Character mode works as before.
- **Stricter Humanoit pairing:** the panel now starts only node with Humanoit's own `mcp/server.mjs` from a disk on this computer, with nothing else on the line.
- **MetaHumans (optional, your own):** people you exported from your own Unreal project can be added like any character. They arrive dressed, stand relaxed,
  blink, wear other clothes, smile or frown, look at things, and walk with the motion-capture clips, which are fitted to them. One tool, `metahuman`, and
  one guide, only while an asset folder holds a `metahumans.json`. Nothing of Epic's ships with the panel, and builds with a MetaHuman cannot be shared to the gallery.
  They can also speak recorded lines (a `.wav` with a `.face.json` made by Unreal Engine 5.9's audio-driven animation): lips and brows follow the sound.
- MetaHumans with a local model: `metahuman` can turn a person to face another, waves and other gestures move only the upper body and end standing, `after` lets people take turns (a line, then an answer or a wave), routines can play once, and asking for one person by name no longer brings in another. `run_js` points out rotations given in degrees.
- **Exported games keep the characters alive:** clips, walks, waves, blinking, eyes and spoken lines play in the exported file, from the start and in the order they were given in the panel. Speech begins at the first click, tap or key press (a browser rule); a small hint says so. The export's answer lists who does what. The walk of a Humanoit character is exported too.
- **Third-person games:** walls, furniture and people now stop the player, a player whose origin is in its middle no longer sinks into the floor, and W walks straight ahead.
- **Characters react to the player:** game scripts can use `game.say( who, line )` and `game.animate( who, clip )`, for example when the player walks up. The same in play mode and in exported games; wrong names are pointed out when the script is saved.
- Motion clips you have on this PC are found without internet too.
- **Models sorted by look (optional, your own):** when an asset folder holds a `styles.json`, the model first sees the looks side by side (realistic, painted,
  low-poly ...), picks one for the build, and its model searches stay inside it. It can open a picture sheet of any group with sizes in metres. One tool,
  `asset_looks`, only while there is such a folder; the format is in the README.
- **Realistic light, day and night, and weather:** `game.look( 'real' )` computes the sky (no sky photos): moving sun and moon, clouds, stars, soft light, contact
  shade, bounced light, haze and street lamps that switch on at dusk. The weather changes by itself or on request: rain, storms with thunder, fog, snow that
  settles, and now and then a sandstorm. Streets get wet and mirror the lamps, roofs keep places dry, rooms get their own light. In the panel and in
  exported games. Guide: `day-night-weather`. The model no longer searches for sky photos.
- **Fewer dead ends for the model:** a look switched on in passing is kept as a script instead of vanishing with the next change; saving a script while the game runs starts
  the game again; a hidden aim dot is called hidden, not off-centre; the finished models are named before houses are built from blocks; choosing realistic models names the realistic light, and
  code that starts on a sun, fog or rain of its own is pointed to it; "a person" finds somebody in everyday clothes.
- **Models stand where they should:** a tilted model is measured by its points (one house floated 10 m up), and a tree or car asked into a house goes next to it, not onto the roof.
  Lamps are found by their model as well as by their name, and lamps added after the look light up too.
- **Playing:** code that moves something while the game runs is told that Stop undoes it; a first-person game that starts with its back to everything is told which way to turn;
  rain wets the street also when the clock is slowed down or stopped.
- **Rooms at night:** the eye gets used to lamplight, so a lit room no longer turns orange (red, pink and blue light keep their colour), and the sky behind its window is dark;
  rain is seen through window glass and no longer pokes through thin ceilings and walls;
  a wall in front of the player does not count as something to look at.
- **People no longer stand with their arms straight out:** the arms of a newly added character hang down until a clip plays (Unreal mannequin, Mixamo and Rocketbox skeletons).
- **Men in Character mode:** the style guide has a male starting point and Humanoit's four new short haircuts.
- **The same model in many places with one call:** `add_asset` takes `places`, so a street of lamps or a floor of tiles is one step, and `turn` in degrees.
- Code that calls a tool as if it were a function is told so before anything runs. Before, the browser's "not defined" sent a model looking for it for 15 steps.
- **Smaller game files:** large pictures in an exported game are stored as WebP instead of PNG. Colours look the same, normal maps and see-through parts stay exact, small pictures are untouched.
- `game.shell` takes `ask`, the heading above the choices, so a menu with Continue and New game no longer asks "How hard?".
- **Make your own materials (optional, needs ComfyUI):** with ComfyUI running and the MOSS-Image and Comfy Tatami models installed, the model can turn a
  description or your own photo into a tiling material (colour, bumps, roughness, crevice shadow) with one tool, `make_material`. Everything runs on
  your PC. The chat model is unloaded while it draws and comes back by itself.
- **Abandoned Diner sample pack:** five materials made that way, found with search_assets and usable without ComfyUI.
- **Textures get their real size:** a covered object shows the surface in metres on every side, so wall tiles are square on a long wall. `repeat` still forces a number.

## 0.3.0 (2026-12-23)

- **3D print mode (needs Sculta):** a "3D print" button beside Character. The model designs one real-size part in millimetres (eleven recipes such as box
  with lid, hook, bracket, stand and knob, or its own shape), checks it (closed, fits your printer, flat on the bed, thinnest wall, supports) and
  saves an STL. One tool, `make_part`, only in this mode, and one guide, `print-parts`. Your printer's size goes in Settings.
- **Stop puts everything back:** objects return to where they stood when Play started, and an exported game or app always starts from there, even when
  it is made while the game runs. Before, a hero that a test run had moved stayed there. Changes made with modify_object during play are kept.
- **Finished games in two calls:** `game.look("golden")` (sun, shadows that follow the player, sky, fog, glow and colour; eight looks) and
  `game.shell({ title, start })` (title, difficulty, how to play, pause, HUD, win and lose for mouse, keyboard and gamepad). In the panel and in
  exported games. Guide: `finished-game`.
- Games with heavy models or HDR skies export again: mesh and sky data is stored compactly (about a quarter of the size, same values), up to 280 MB, and a
  scene that is too big says so. Before, anything over 50 MB failed with only "Failed to fetch".
- The controls check presses A to get through a game's start, difficulty and "Try again" menus before it tests the controls, and says so when a menu does not close. Before, it tested the stick behind an open menu and blamed the game.
- **Gamepad in menus:** start, pause and game-over screens made of real buttons can be used with the pad (d-pad or stick, A, B,
  Menu), in the panel and in exported games. The press that starts the game no longer also jumps.
- **Gamepad, more:** pads without a known layout, rumble, `pad.active` for "A to start" prompts, `pad.lost` for pausing.
- **Optional Android apps:** with the Android SDK and a JDK installed and the switch in Settings on, the model can pack the open game
  as an Android app and install it on a connected phone or tablet (one tool, `android`, and one guide, `android-apps`).

## 0.2.2 (2026-12-21)

- **WebGPU renderer, experimental and off by default:** open the panel with `?renderer=webgpu` to draw with
  three.js's WebGPU renderer from the same r188 (its build files and 145 WebGPU add-ons are now shipped). Standard
  materials, the kit, `look`, placement, `add_asset` and `play_animation` work. Not working there: EffectComposer
  post effects, `Sky`, `Water` and anything else built on ShaderMaterial; exported games stay WebGL; guides and
  tools do not know about it yet.
- **Showcase:** `showcase/neon-club.html` is one hand-built scene that runs on both renderers
  (`?renderer=webgl` or `webgpu`) to compare them: reflections on a wet floor, light shafts, bloom, lens colour
  fringing and grain, and a crowd of 60 dancers drawn from three skeletons. It needs dance clips in the models
  folder (named at the top of the file).
- **three.js r188** (0.188.0) replaces r187: core, 302 WebGL add-ons, 357 official examples, the manual and 757
  docs pages. No panel code needed changing to run on it.
- **Metals are no longer black without an environment map.** In r188 a `HemisphereLight` or `AmbientLight` also
  reflects on standard and physical materials, so a gold or steel object lit by plain lights now looks like metal.
  Scenes that use an environment map together with a hemisphere or ambient fill get slightly brighter.
- **Removed by three.js in r188:** `GTAOPass`, `SSAOPass`, `SAOPass`, `SSRPass`, `TAARenderPass`, `SavePass`,
  `Water2`, `Refractor`, `ProgressiveLightMap`, `GammaCorrectionShader` and 13 other shader files. Screen-space
  ambient occlusion now exists only for the WebGPU renderer, which this panel does not use. A script that asks
  for one of them gets a message naming the replacement. `LightProbe` is deprecated and lights nothing.
- **Guides corrected for r188:** `post-effects`, `addons`, `why-invisible`, and the lighting and post-processing
  guides of the three.js reference pack.
- **Sky:** the `sky-and-water` guide names the cloud and sun-size settings of the r188 `Sky`.
- **New add-ons from r188:** `misc/LoadingScreen.js`, `math/Halton.js`.
- **Instant sounds and particles:** `play_sound` now also takes 15 built-in sounds by name (coin, jump, hit,
  explode, win ...), made on the spot by ZzFX (MIT, in `vendor/zzfx`); scripts call `game.sfx.play("coin")`.
  `game.burst("sparks", position)` and `game.trail(object)` make particles that clean themselves up. All three
  also work in an exported game.
- **Two new tools:** `scene_diff` (what changed since the last check, much shorter than the full scene list) and
  `perf_check` (frames per second, draw calls, triangles, heaviest objects).
- **Clearer feedback:** `look` names objects that are in the scene but not in the picture and says why (hidden,
  zero size, see-through, too small). `read_console` adds one "fix:" line per kind of error.
- **Five short guides** loaded by name: `sfx`, `vfx-bursts`, `errors`, `why-invisible`, `many-things`. They
  share one names-only line in the prompt.
- **Asset library:** four new tools. `search_assets` finds models, characters, motion clips, sounds, skies and
  textures in your own folders (Settings: "Asset folders") and in free online libraries: Poly Haven (CC0), the
  CMU, 100STYLE and Parkour motion-capture sets, and SFXMint sounds (CC0, AI-generated). `add_asset` places one,
  `play_animation` plays clips on a character, `play_sound` plays a sound. Nothing is bundled; online assets are
  fetched one at a time; credits that are owed go into `exports/CREDITS.txt` by themselves.
- **Characters that animate properly:** one body with many clips, blending between clips, looping walks played on
  the spot with the character moved at the clip's own speed, files in centimetres brought to metres. Clips made
  for a different skeleton are not offered, and the model is told why instead of twisting the character.
- **Fixed:** models compressed with meshopt (many free model and motion sets) now load. `run_js` no longer takes
  hand-written model loaders or AnimationMixer code and points to the tools instead.
- **Optional Sculta props:** if you have installed Sculta (a separate modelling program, GPL-3.0-or-later, not
  part of this panel: https://github.com/wrong-nebula/sculta), the model gets one more tool, `make_prop`, and one
  guide, `sculta-props`, for curved, hollow and cut shapes (boat hulls, lamps, furniture, mugs). The panel finds
  `sculta` on your PATH, or you give its path in Settings or `SCULTA_PATH`. The prop arrives as one named group,
  upright, in metres, standing on its base, so the placement helpers work on it. Sculta's error messages go back
  to the model unchanged, with a plain hint. Without Sculta nothing changes: no tool, no guide, no extra text.
- **Character mode uses Humanoit's own workflows:** eleven short guides adapted from Humanoit's assistant skills
  (wizard, fitting, body, face, hair, clothing, hands, feet, smoothing, stylization, anime), loaded on demand, with
  Humanoit's order of parts and its look, compare, adjust review after each part. A Humanoit folder on your computer
  adds the matching parts of its installed skills. New read-only `character_measure` tool. The adult-only rules,
  the mature-mode gate and the tool allowlist are otherwise unchanged.

## 0.2.1 (2026-12-20)

- **Character mode is easy to find:** a Character button beside the Viewport and Test prompts tabs, and a
  "Create a character in Humanoit" example on the empty chat. Both open the Humanoit pane. While Humanoit is not
  connected the pane lists what to install and where, in three steps. The pairing box now hides once connected.
- Test prompts: the Dataset count no longer reads "NaN" when the dataset is not set up.
- **Flicker (z-fighting) check:** every `look` now reports overlapping surfaces in the same plane, a camera range that
  is too wide and shadow lights without bias, as a short list the model can act on. `look` with `fix_flicker: true`
  and a new **Fix flicker** follow-up button apply the fixes. Lights added with `add_object` get a shadow bias, the
  viewport grid sits 6 cm under y = 0 so a ground plane covers it, and the build-basics guide tells the model to keep
  overlays 1 cm above the surface under them.
- **Placement check and helpers:** every `look` also lists objects that float, are sunk, have a loose part, sit under
  or inside another object (a boat under a dock) or stand on the wrong surface (a tree on a road). `look` with
  `fix_placement: true` and a **Fix placement** follow-up button fix the simple ones. New script helpers
  `game.placeOn`, `game.stack`, `game.beside`, `game.scatter` (with "only on grass" and footprints to avoid) and
  `game.tagSurface`, also in exported games, and a `placement` guide. Ticking a stage runs the checks and returns only
  new findings; open findings survive a compaction.
- **Stage gate:** a stage cannot be ticked while the placement or flicker check has open findings. The model fixes
  them or marks one as meant (`Intended: <name>, <why>`); after two refusals the tick is accepted with the findings
  listed. `look` points out when it has listed the same findings three times running.
- **`look` shows more than one angle:** big scenes get small views from above and from the other side, and objects
  flagged by the checks get a close-up, all in the one picture the model already receives.
- **Saved chats:** every run is written to `data/runs/` as it goes (`transcript.md` and `transcript.json`: prompt,
  plan, replies, tool calls with short results, check findings), with keys, paths and names taken out, and an
  **Open run folder** link under the turn. Can be switched off in Settings.
- The tuned-model list can be put in your own order and relabelled per computer (`order` and `label` in
  `model-profiles.local.json`); the first one is the daily pick.
- A model that calls `look` three times in a row without changing the scene is told to finish or change something,
  and `look` says when the framing is already fine.
- **Size sheet and scale check:** `look` lists objects far from the real size their name says (a 5 m door) and roofs
  built upside down, `fix_scale: true` resizes them, and `game.size('door')` gives the usual size in scripts.
- **Building blocks:** `game.kit` has a house with a correct roof, trees, terraces, roads, a dock, a boat and more, at
  real sizes and standing on their base; `at: [x, z]` puts one on the surface under that spot (guide `kit`).
- **Layout first:** a `layout` tool checks a map of zones before anything is built and the Plan card shows the map;
  scripts build from it with `game.zone(name)`.
- **Worked examples:** three short example builds as guides (harbour village, campsite, market square), each run as
  a test that must come out with no findings.
- **Repeated findings become proposed lessons:** a kind of finding the checks report in three runs adds a proposed
  lesson to Lessons, once.
- Framing: a sea or ground far wider than the scene on it no longer pushes the camera away.
- `look` costs less to read: its object list is the top-level objects only (40 at most), and a model server that
  reads slowly gets a smaller picture.
- The viewport status line names the panel version ("0 objects · three.js r187 · panel 0.2.1"), read from the
  server, so an old build says so on screen.
- Composer: Send and the other buttons are no longer clipped with a long mode or model name; the two chips shrink
  with an ellipsis instead.
- **Start button per model** in the picker's tuned list: stops the other local models (after a warning) and starts
  the chosen one, with Stopping / Starting / Loading until it answers. LM Studio and Ollama through their own
  load and unload APIs; anything else through `start` / `stop` commands you write in `providers.local.json`. A
  request can only name a model id; the GPU lock is respected (README, Picking the model).
- **Documents and pictures as build context:** attach text, Markdown or a picture with the composer button, by
  dropping it on the chat, or with Ctrl+V. Removable chips before sending; sent to the model as marked reference
  material (not instructions) with a size cap (README, Documents and pictures as build context).
- **Plan card:** the model's plan stays in view right above the chat box (goal, stages as a live checklist), tool rows are
  grouped under their stage, and a run that starts building without a plan is sent back once to write it.
- **Context and rounds:** the context budget now follows the window the model server reports (Auto, up to 256K)
  instead of a fixed 64K, and Settings shows it. Rounds means rounds without a finished stage, so a long plan no
  longer stops every 30 rounds.
- `node tests/run-all.mjs` runs every no-GPU test of the panel.

## 0.2.0 (2026-12-20)

- **Character mode (Humanoit):** the model shapes a realistic adult character in a local Humanoit editor through
  Humanoit's own MCP server (six `character_*` tools, a pane with a picture after every step), then exports it,
  slims it for games (meshoptimizer + smaller textures, 99.6 MB to 13.7 MB on one export) and puts it in the scene
  with an optional retargeted walk. A `character-styles` guide gives six styles as slider values. Adults only and no
  real people, in the guide and clamped by the panel server for every caller. Nothing of Humanoit or Epic ships with the panel.
- Humanoit 1.1/1.2: outfit, hairstyle and render-style tools; server-side tool allowlist; resume after the editor reopens.
- Build from my picture (reference beside the result each round, kept for Compare) and Describe my picture (coarse traits only).
- Mature mode behind an 18+ consent gate, with the rules enforced in the server (README, Character mode).
- Style guide: five styles built on the creator's own skills (sci-fi dropped, fantasy renamed rugged outdoors).
- Also in 0.2.0: all r187 WebGL add-ons with Rapier physics, a warm sunset recipe, whole stages per call, the first-run
  setup, Critique, Share this build, the cloud API key box and Compare two runs. See the root CHANGELOG.md.

## 0.1.1 (2026-12-19)

- Display name is now **three.js Local Agent Panel** (page title, header, README). Folder and file names are unchanged.

- **Controls that are never backwards:** one action map for keyboard, mouse and gamepad (`game.actions()`), camera-relative
  movement (`game.moveVector( camera )`), in the panel and in exported games. All six mode rigs use it. A `controls` guide
  spells out the sign rules, and `game {action: "controls"}` presses every action and checks the result on screen
  (W up the screen, D right, mouse and stick right turn right, stick up looks up, jump goes up).
- The converted ccore dataset ships in `datasets/ccore/` (index, WebP thumbnails and gzip-packed reference scenes, about
  60 MB); scenes matching the release word filter are dropped. Model vs reference runs offline on the panel's three.js. An About popover (ⓘ) lists the credits.

- **Test prompts** tab: scenes, games by mode, stress tests, private local prompts and the ccore/ThreeJS-3D-Scenes
  dataset (MIT, CCORE; converted locally by `harness/dataset/convert_ccore.py`, not shipped). One-click runs, last result
  per prompt, Compare per model and Model vs reference. `harness/suite.mjs` runs the same list headless into the same results.

- **Game modes:** first person, third person, top-down, side-scroller, isometric and racing. A game prompt that names no
  camera gets a mode card before any model call; a prompt that names one gets a mode chip. Each mode has a guide and a
  tested rig (camera, controls, gamepad) and its own camera check. `harness/run.mjs --mode`, default: the model chooses.
- `game.pad()` in game scripts and exports: the first gamepad, standard mapping, radial deadzone, `hit()` for presses.
- Fix: a framing tween started by adding an object no longer moves the camera in play mode.
- `harness/run.mjs --eval <expr>` runs a page test in the empty panel (`tests/rigs.page.js`, `tests/modes.page.js`).

- **Camera check** (`js/framing-check.js`): `game` `press`, `playtest` and `act` check that the hero (`player`) is well
  framed, and say what to fix. `harness/run.mjs --page` samples it every 0.4 s and reports fps and draw calls.
- New guide **third-person-camera**: framing numbers with sources, and a tested r187 follow-camera rig (size on
  screen sets the distance, recentring, wall pull-in, speed pull-back, gamepad right stick). `make-a-game` points to it.
- Fix: orbit controls no longer re-aim the camera every frame in play mode, in the panel and in exports. Before, a
  game's camera script was undone each frame.
- Exports set `window.__game` for automated playtests.

## 0.1.0 (2026-12-19)

First release.

- **Panel:** a chat column beside a live three.js r187 viewport, drawn after the agent panel in Artokun's
  comfyui-mcp. One local page, no build step, no npm dependencies (Node 22+).
- **Backends:** any OpenAI-compatible `/v1` endpoint (llama.cpp, Strata, LM Studio, vLLM, Ollama). The panel's
  server forwards requests, so the model server needs no CORS headers. Loopback only unless `ALLOW_REMOTE_LLM=1`.
- **Model picker:** search across providers, recently used models, custom endpoints, and optional measured
  profiles (`shared/agent-core/model-profiles.json`) with speed and viewport memory for each context size.
- **Eleven tools:** `get_scene`, `inspect_object`, `add_object`, `modify_object`, `run_js`, `look`, `game`,
  `read_console`, `docs`, `skill`, `progress`.
- **Watch mode:** objects grow in, the camera follows the build, one plain sentence before each batch of steps, undo.
- **Long builds:** a context budget with auto-compaction at 75%, a progress note, recovery when a reply is cut
  off at the output limit, and a stop after repeated identical errors.
- **Games:** named game scripts, play mode, a key-press playtest the model can run on its own game, and export to
  one standalone HTML file.
- **Guides:** the panel's own guides, the CloudAI-X three.js skills (MIT), fifteen game-dev guides from
  awesome-gamedev-agent-skills (Apache-2.0, with NOTICE), and a search over the bundled r187 class docs.
- **Follow-up buttons** under each reply: suggestions from the model, from the progress note, and fixed ones.
- **Headless harness:** runs the page in headless Chrome, saves render, scene JSON and a full log, records demo
  clips (`--demo --record`), and has a scripted fake model for testing the loop without one.
- **Live view:** `harness/live.mjs` shows the newest frame of a headless run on another device.
- **Example prompts:** a one-sentence lighthouse, a village, a bowling game, and a library of 20 staged prompts.

## 0.3.0 (2026-12-23)

- **3D print mode (needs Sculta):** a "3D print" button beside Character. The model designs one real-size part in millimetres (eleven recipes such as box
  with lid, hook, bracket, stand and knob, or its own shape), checks it (closed, fits your printer, flat on the bed, thinnest wall, supports) and
  saves an STL. One tool, `make_part`, only in this mode, and one guide, `print-parts`. Your printer's size goes in Settings.
- **Stop puts everything back:** objects return to where they stood when Play started, and an exported game or app always starts from there, even when
  it is made while the game runs. Before, a hero that a test run had moved stayed there. Changes made with modify_object during play are kept.
- **Finished games in two calls:** `game.look("golden")` (sun, shadows that follow the player, sky, fog, glow and colour; eight looks) and
  `game.shell({ title, start })` (title, difficulty, how to play, pause, HUD, win and lose for mouse, keyboard and gamepad). In the panel and in
  exported games. Guide: `finished-game`.
- Games with heavy models or HDR skies export again: mesh and sky data is stored compactly (about a quarter of the size, same values), up to 280 MB, and a
  scene that is too big says so. Before, anything over 50 MB failed with only "Failed to fetch".
- The controls check presses A to get through a game's start, difficulty and "Try again" menus before it tests the controls, and says so when a menu does not close. Before, it tested the stick behind an open menu and blamed the game.
- **Gamepad in menus:** start, pause and game-over screens made of real buttons can be used with the pad (d-pad or stick, A, B,
  Menu), in the panel and in exported games. The press that starts the game no longer also jumps.
- **Gamepad, more:** pads without a known layout, rumble, `pad.active` for "A to start" prompts, `pad.lost` for pausing.
- **Optional Android apps:** with the Android SDK and a JDK installed and the switch in Settings on, the model can pack the open game
  as an Android app and install it on a connected phone or tablet (one tool, `android`, and one guide, `android-apps`).

## 0.2.2 (2026-12-21)

- **WebGPU renderer, experimental and off by default:** open the panel with `?renderer=webgpu` to draw with
  three.js's WebGPU renderer from the same r188 (its build files and 145 WebGPU add-ons are now shipped). Standard
  materials, the kit, `look`, placement, `add_asset` and `play_animation` work. Not working there: EffectComposer
  post effects, `Sky`, `Water` and anything else built on ShaderMaterial; exported games stay WebGL; guides and
  tools do not know about it yet.
- **Showcase:** `showcase/neon-club.html` is one hand-built scene that runs on both renderers
  (`?renderer=webgl` or `webgpu`) to compare them: reflections on a wet floor, light shafts, bloom, lens colour
  fringing and grain, and a crowd of 60 dancers drawn from three skeletons. It needs dance clips in the models
  folder (named at the top of the file).
- **three.js r188** (0.188.0) replaces r187: core, 302 WebGL add-ons, 357 official examples, the manual and 757
  docs pages. No panel code needed changing to run on it.
- **Metals are no longer black without an environment map.** In r188 a `HemisphereLight` or `AmbientLight` also
  reflects on standard and physical materials, so a gold or steel object lit by plain lights now looks like metal.
  Scenes that use an environment map together with a hemisphere or ambient fill get slightly brighter.
- **Removed by three.js in r188:** `GTAOPass`, `SSAOPass`, `SAOPass`, `SSRPass`, `TAARenderPass`, `SavePass`,
  `Water2`, `Refractor`, `ProgressiveLightMap`, `GammaCorrectionShader` and 13 other shader files. Screen-space
  ambient occlusion now exists only for the WebGPU renderer, which this panel does not use. A script that asks
  for one of them gets a message naming the replacement. `LightProbe` is deprecated and lights nothing.
- **Guides corrected for r188:** `post-effects`, `addons`, `why-invisible`, and the lighting and post-processing
  guides of the three.js reference pack.
- **Sky:** the `sky-and-water` guide names the cloud and sun-size settings of the r188 `Sky`.
- **New add-ons from r188:** `misc/LoadingScreen.js`, `math/Halton.js`.
- **Instant sounds and particles:** `play_sound` now also takes 15 built-in sounds by name (coin, jump, hit,
  explode, win ...), made on the spot by ZzFX (MIT, in `vendor/zzfx`); scripts call `game.sfx.play("coin")`.
  `game.burst("sparks", position)` and `game.trail(object)` make particles that clean themselves up. All three
  also work in an exported game.
- **Two new tools:** `scene_diff` (what changed since the last check, much shorter than the full scene list) and
  `perf_check` (frames per second, draw calls, triangles, heaviest objects).
- **Clearer feedback:** `look` names objects that are in the scene but not in the picture and says why (hidden,
  zero size, see-through, too small). `read_console` adds one "fix:" line per kind of error.
- **Five short guides** loaded by name: `sfx`, `vfx-bursts`, `errors`, `why-invisible`, `many-things`. They
  share one names-only line in the prompt.
- **Asset library:** four new tools. `search_assets` finds models, characters, motion clips, sounds, skies and
  textures in your own folders (Settings: "Asset folders") and in free online libraries: Poly Haven (CC0), the
  CMU, 100STYLE and Parkour motion-capture sets, and SFXMint sounds (CC0, AI-generated). `add_asset` places one,
  `play_animation` plays clips on a character, `play_sound` plays a sound. Nothing is bundled; online assets are
  fetched one at a time; credits that are owed go into `exports/CREDITS.txt` by themselves.
- **Characters that animate properly:** one body with many clips, blending between clips, looping walks played on
  the spot with the character moved at the clip's own speed, files in centimetres brought to metres. Clips made
  for a different skeleton are not offered, and the model is told why instead of twisting the character.
- **Fixed:** models compressed with meshopt (many free model and motion sets) now load. `run_js` no longer takes
  hand-written model loaders or AnimationMixer code and points to the tools instead.
- **Optional Sculta props:** if you have installed Sculta (a separate modelling program, GPL-3.0-or-later, not
  part of this panel: https://github.com/wrong-nebula/sculta), the model gets one more tool, `make_prop`, and one
  guide, `sculta-props`, for curved, hollow and cut shapes (boat hulls, lamps, furniture, mugs). The panel finds
  `sculta` on your PATH, or you give its path in Settings or `SCULTA_PATH`. The prop arrives as one named group,
  upright, in metres, standing on its base, so the placement helpers work on it. Sculta's error messages go back
  to the model unchanged, with a plain hint. Without Sculta nothing changes: no tool, no guide, no extra text.
- **Character mode uses Humanoit's own workflows:** eleven short guides adapted from Humanoit's assistant skills
  (wizard, fitting, body, face, hair, clothing, hands, feet, smoothing, stylization, anime), loaded on demand, with
  Humanoit's order of parts and its look, compare, adjust review after each part. A Humanoit folder on your computer
  adds the matching parts of its installed skills. New read-only `character_measure` tool. The adult-only rules,
  the mature-mode gate and the tool allowlist are otherwise unchanged.

## 0.2.1 (2026-12-20)

- **Character mode is easy to find:** a Character button beside the Viewport and Test prompts tabs, and a
  "Create a character in Humanoit" example on the empty chat. Both open the Humanoit pane. While Humanoit is not
  connected the pane lists what to install and where, in three steps. The pairing box now hides once connected.
- Test prompts: the Dataset count no longer reads "NaN" when the dataset is not set up.
- **Flicker (z-fighting) check:** every `look` now reports overlapping surfaces in the same plane, a camera range that
  is too wide and shadow lights without bias, as a short list the model can act on. `look` with `fix_flicker: true`
  and a new **Fix flicker** follow-up button apply the fixes. Lights added with `add_object` get a shadow bias, the
  viewport grid sits 6 cm under y = 0 so a ground plane covers it, and the build-basics guide tells the model to keep
  overlays 1 cm above the surface under them.
- **Placement check and helpers:** every `look` also lists objects that float, are sunk, have a loose part, sit under
  or inside another object (a boat under a dock) or stand on the wrong surface (a tree on a road). `look` with
  `fix_placement: true` and a **Fix placement** follow-up button fix the simple ones. New script helpers
  `game.placeOn`, `game.stack`, `game.beside`, `game.scatter` (with "only on grass" and footprints to avoid) and
  `game.tagSurface`, also in exported games, and a `placement` guide. Ticking a stage runs the checks and returns only
  new findings; open findings survive a compaction.
- **Stage gate:** a stage cannot be ticked while the placement or flicker check has open findings. The model fixes
  them or marks one as meant (`Intended: <name>, <why>`); after two refusals the tick is accepted with the findings
  listed. `look` points out when it has listed the same findings three times running.
- **`look` shows more than one angle:** big scenes get small views from above and from the other side, and objects
  flagged by the checks get a close-up, all in the one picture the model already receives.
- **Saved chats:** every run is written to `data/runs/` as it goes (`transcript.md` and `transcript.json`: prompt,
  plan, replies, tool calls with short results, check findings), with keys, paths and names taken out, and an
  **Open run folder** link under the turn. Can be switched off in Settings.
- The tuned-model list can be put in your own order and relabelled per computer (`order` and `label` in
  `model-profiles.local.json`); the first one is the daily pick.
- A model that calls `look` three times in a row without changing the scene is told to finish or change something,
  and `look` says when the framing is already fine.
- **Size sheet and scale check:** `look` lists objects far from the real size their name says (a 5 m door) and roofs
  built upside down, `fix_scale: true` resizes them, and `game.size('door')` gives the usual size in scripts.
- **Building blocks:** `game.kit` has a house with a correct roof, trees, terraces, roads, a dock, a boat and more, at
  real sizes and standing on their base; `at: [x, z]` puts one on the surface under that spot (guide `kit`).
- **Layout first:** a `layout` tool checks a map of zones before anything is built and the Plan card shows the map;
  scripts build from it with `game.zone(name)`.
- **Worked examples:** three short example builds as guides (harbour village, campsite, market square), each run as
  a test that must come out with no findings.
- **Repeated findings become proposed lessons:** a kind of finding the checks report in three runs adds a proposed
  lesson to Lessons, once.
- Framing: a sea or ground far wider than the scene on it no longer pushes the camera away.
- `look` costs less to read: its object list is the top-level objects only (40 at most), and a model server that
  reads slowly gets a smaller picture.
- The viewport status line names the panel version ("0 objects · three.js r187 · panel 0.2.1"), read from the
  server, so an old build says so on screen.
- Composer: Send and the other buttons are no longer clipped with a long mode or model name; the two chips shrink
  with an ellipsis instead.
- **Start button per model** in the picker's tuned list: stops the other local models (after a warning) and starts
  the chosen one, with Stopping / Starting / Loading until it answers. LM Studio and Ollama through their own
  load and unload APIs; anything else through `start` / `stop` commands you write in `providers.local.json`. A
  request can only name a model id; the GPU lock is respected (README, Picking the model).
- **Documents and pictures as build context:** attach text, Markdown or a picture with the composer button, by
  dropping it on the chat, or with Ctrl+V. Removable chips before sending; sent to the model as marked reference
  material (not instructions) with a size cap (README, Documents and pictures as build context).
- **Plan card:** the model's plan stays in view right above the chat box (goal, stages as a live checklist), tool rows are
  grouped under their stage, and a run that starts building without a plan is sent back once to write it.
- **Context and rounds:** the context budget now follows the window the model server reports (Auto, up to 256K)
  instead of a fixed 64K, and Settings shows it. Rounds means rounds without a finished stage, so a long plan no
  longer stops every 30 rounds.
- `node tests/run-all.mjs` runs every no-GPU test of the panel.

## 0.2.0 (2026-12-20)

- **Character mode (Humanoit):** the model shapes a realistic adult character in a local Humanoit editor through
  Humanoit's own MCP server (six `character_*` tools, a pane with a picture after every step), then exports it,
  slims it for games (meshoptimizer + smaller textures, 99.6 MB to 13.7 MB on one export) and puts it in the scene
  with an optional retargeted walk. A `character-styles` guide gives six styles as slider values. Adults only and no
  real people, in the guide and clamped by the panel server for every caller. Nothing of Humanoit or Epic ships with the panel.
- Humanoit 1.1/1.2: outfit, hairstyle and render-style tools; server-side tool allowlist; resume after the editor reopens.
- Build from my picture (reference beside the result each round, kept for Compare) and Describe my picture (coarse traits only).
- Mature mode behind an 18+ consent gate, with the rules enforced in the server (README, Character mode).
- Style guide: five styles built on the creator's own skills (sci-fi dropped, fantasy renamed rugged outdoors).
- Also in 0.2.0: all r187 WebGL add-ons with Rapier physics, a warm sunset recipe, whole stages per call, the first-run
  setup, Critique, Share this build, the cloud API key box and Compare two runs. See the root CHANGELOG.md.

## 0.1.1 (2026-12-19)

- Display name is now **three.js Local Agent Panel** (page title, header, README). Folder and file names are unchanged.

- **Controls that are never backwards:** one action map for keyboard, mouse and gamepad (`game.actions()`), camera-relative
  movement (`game.moveVector( camera )`), in the panel and in exported games. All six mode rigs use it. A `controls` guide
  spells out the sign rules, and `game {action: "controls"}` presses every action and checks the result on screen
  (W up the screen, D right, mouse and stick right turn right, stick up looks up, jump goes up).
- The converted ccore dataset ships in `datasets/ccore/` (index, WebP thumbnails and gzip-packed reference scenes, about
  60 MB); scenes matching the release word filter are dropped. Model vs reference runs offline on the panel's three.js. An About popover (ⓘ) lists the credits.

- **Test prompts** tab: scenes, games by mode, stress tests, private local prompts and the ccore/ThreeJS-3D-Scenes
  dataset (MIT, CCORE; converted locally by `harness/dataset/convert_ccore.py`, not shipped). One-click runs, last result
  per prompt, Compare per model and Model vs reference. `harness/suite.mjs` runs the same list headless into the same results.

- **Game modes:** first person, third person, top-down, side-scroller, isometric and racing. A game prompt that names no
  camera gets a mode card before any model call; a prompt that names one gets a mode chip. Each mode has a guide and a
  tested rig (camera, controls, gamepad) and its own camera check. `harness/run.mjs --mode`, default: the model chooses.
- `game.pad()` in game scripts and exports: the first gamepad, standard mapping, radial deadzone, `hit()` for presses.
- Fix: a framing tween started by adding an object no longer moves the camera in play mode.
- `harness/run.mjs --eval <expr>` runs a page test in the empty panel (`tests/rigs.page.js`, `tests/modes.page.js`).

- **Camera check** (`js/framing-check.js`): `game` `press`, `playtest` and `act` check that the hero (`player`) is well
  framed, and say what to fix. `harness/run.mjs --page` samples it every 0.4 s and reports fps and draw calls.
- New guide **third-person-camera**: framing numbers with sources, and a tested r187 follow-camera rig (size on
  screen sets the distance, recentring, wall pull-in, speed pull-back, gamepad right stick). `make-a-game` points to it.
- Fix: orbit controls no longer re-aim the camera every frame in play mode, in the panel and in exports. Before, a
  game's camera script was undone each frame.
- Exports set `window.__game` for automated playtests.

## 0.1.0 (2026-12-19)

First release.

- **Panel:** a chat column beside a live three.js r187 viewport, drawn after the agent panel in Artokun's
  comfyui-mcp. One local page, no build step, no npm dependencies (Node 22+).
- **Backends:** any OpenAI-compatible `/v1` endpoint (llama.cpp, Strata, LM Studio, vLLM, Ollama). The panel's
  server forwards requests, so the model server needs no CORS headers. Loopback only unless `ALLOW_REMOTE_LLM=1`.
- **Model picker:** search across providers, recently used models, custom endpoints, and optional measured
  profiles (`shared/agent-core/model-profiles.json`) with speed and viewport memory for each context size.
- **Eleven tools:** `get_scene`, `inspect_object`, `add_object`, `modify_object`, `run_js`, `look`, `game`,
  `read_console`, `docs`, `skill`, `progress`.
- **Watch mode:** objects grow in, the camera follows the build, one plain sentence before each batch of steps, undo.
- **Long builds:** a context budget with auto-compaction at 75%, a progress note, recovery when a reply is cut
  off at the output limit, and a stop after repeated identical errors.
- **Games:** named game scripts, play mode, a key-press playtest the model can run on its own game, and export to
  one standalone HTML file.
- **Guides:** the panel's own guides, the CloudAI-X three.js skills (MIT), fifteen game-dev guides from
  awesome-gamedev-agent-skills (Apache-2.0, with NOTICE), and a search over the bundled r187 class docs.
- **Follow-up buttons** under each reply: suggestions from the model, from the progress note, and fixed ones.
- **Headless harness:** runs the page in headless Chrome, saves render, scene JSON and a full log, records demo
  clips (`--demo --record`), and has a scripted fake model for testing the loop without one.
- **Live view:** `harness/live.mjs` shows the newest frame of a headless run on another device.
- **Example prompts:** a one-sentence lighthouse, a village, a bowling game, and a library of 20 staged prompts.
