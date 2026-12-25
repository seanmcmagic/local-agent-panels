---
name: people
description: People who live in the scene: walk about, chat in groups, notice and greet the player, step aside, run from rain. Use for every town, street, cafe, park, station or shop with people in it.
---
# People who live there: `game.people`

One call for everybody, saved as the script `people`. You say who does what; walking round houses, turning heads, greeting,
making way and sheltering from rain are done for you.
```js
await game.people( {
  Anna:  { walk: [ [ -12, 4.5 ], [ 14, 4.5 ], [ 14, -4.5 ] ], says: [ 'Evening!', 'You again. Nice.' ] },
  Ben:   { chat: 'corner', says: [ 'Oh, hi!' ] },
  Cleo:  { chat: 'corner' },
  Dan:   { sit: true, says: [ 'Lovely evening, isn\'t it?' ] },
  Ella:  {},
}, { talk: { corner: [ 'Did you hear about the bakery?', 'No, what?', 'It opens on Monday.' ] } } );
```
| What | Means |
|---|---|
| `walk: [ [ x, z ], ... ]` | strolls from place to place and back, with pauses. Pavements, not the middle of the road |
| `chat: 'word'` | everybody with the same word stands in a ring and talks. Put them within 2 m of each other |
| `sit: true` | sits where you put them: place them on the bench or chair first, facing out |
| `{}` | stands there and looks about, or keeps the movement `play_animation` gave them |
| `says: [ ... ]` | first line at the first meeting, the next ones when the player comes back later |
| `talk: { word: [ ... ] }` | what a chat group says to each other, in turns |
| `clips: { idle: 'moves:...' }` | another movement for `walk`, `run`, `idle`, `talk`, `listen`, `wave`, `nod`, `look`, `sit` |

**They do this by themselves:** look at the player who comes near, wave and greet within 3 m, step aside when the player walks into
them, get out of each other's way, look up when rain, a storm or a sandstorm starts, run to the nearest porch or roof, wait there and
go back when it is dry. The player is the object named `player`.

**Make it a place, not a crowd:** 5 to 8 people is a lively street. Two or three walk, one group chats, one sits. Give each a line that
fits the place and the hour. Leave a porch, an awning or a bus stop with a roof, so that rain has somewhere to go.

**Rules**
- Put people in with `add_asset` (search kind "character", pack rocketbox) before this call, standing on the ground.
- Do not also move, turn or animate the same people in another script. `game.people` does that.
- The answer names what is missing: somebody not in the list, a place nobody can walk to, no roof. Fix that, then go on.
- Something at a certain moment: `game.after( 40, () => game.weather( 'rain', 15 ) )`, 40 seconds into the game.

**Check it once** with `game({ action: "playtest", steps: [ { "wait": 5 }, { "meet": "Anna" }, { "meet": "Ben" } ] })`. The move `meet` takes the
player to that person and says how they reacted, so never move the player or a person yourself to test a greeting. The result has a line per
person: metres walked, noticed the player, greeted, stepped aside, sheltered. Zero metres for a walker means something is in the way.
