---
name: traffic-and-rides
description: Moving cars, taxis, buses and working traffic lights in a real place (game.traffic), and everything the player can drive or ride (game.rides) - cars, bicycles, scooters, skateboards, a helicopter, a small plane, a boat, and the Metro between the real stations. For any city, driving, taxi, skating, flying, subway or train wish.
---
# Traffic and rides

Two calls, each in a saved script of its own, after the cars and the player are in the scene:

```js
// script "traffic": needs a place made with real_place
await game.traffic( { cars: 32 } );
```

```js
// script "rides": works in any scene with a player
await game.rides( { bikes: 2, skateboards: 1, helicopter: true } );
```

- **Order:** `real_place`, parked cars (`add_asset`), the player and the camera script, then `traffic`, then `rides`. Run both again after adding a car or a bike.
- **Traffic** copies the car models that stand in the scene, so park two or three different realistic ones first. Buses, taxis and traffic lights come by themselves. Cars keep to their side of the road (left in London and Tokyo), stop at red, and brake for the player.
  `game.traffic( { cars: 0 to 80, buses: false, taxis: false, lights: false, models: [ "Car" ] } )`. A quiet street: 12. A busy one: 45.
- `game.traffic()` alone already lets the player drive every car, and builds the Metro where there are stations (`rides: false` leaves that out). `game.rides( {...} )` after it adds bicycles, a plane and the rest.
- **Rides:** the player walks up to something and presses X (controller) or E (keyboard) to get in, and again to get out. The screen says so by itself. Every parked car, and every car of the traffic that stands or goes slowly, can be driven.
  `game.rides( { bikes, scooters, skateboards: how many, helicopter: true, plane: true, boat: true, at: { helicopter: [ x, z ] } } )`.
- **Metro:** when the map of the place has two or more stations, `game.rides()` also builds it, with nothing to add: glass entrances at the real stations, a platform underground, a train every few seconds to the next real station. `print( r.said )` gives the station names and where the entrances are, for a mission or a tip in the menu. `metro: false` leaves it out. Venice Beach has no station, Downtown Los Angeles has seven.
- Bicycles, scooters, skateboards, boats, planes and helicopters that you added as models are used when their name says what they are ("Bicycle 1"). What is missing is built and put near the player.
- **Controls, the same for all:** right trigger or W faster, left trigger or S brakes and goes back, left stick or A and D steer. Skateboard: A or Space jumps. Helicopter: A or Space up, B or Shift down, land before getting out. Plane: faster until about 35 mph, then A or Space lifts it off; B or Shift comes down, the brake slows it; roll to a stop before getting out. It stands where the way ahead is open; at the end of the map it turns back, and flying into a house puts it back at the start.
- Do **not** write driving, a chase camera, car movement, traffic lights or "press E" texts yourself, and do not change the walking script: it gets no input while somebody drives.
- **What fits:** Venice and beaches: bikes and skateboards. Downtown: taxis, buses, a helicopter. Beaches and wide roads: a plane. Harbours and rivers: a boat (it needs water on the map or `game.ocean`).
- A mission: `game.riding.now` is what the player rides (`null` on foot) with `kind`, `x`, `z`, and `v` in metres a second. `game.riding.metro.at` is the station the player is in (empty on the street). `game.riding.leave()` puts them on their feet.
- Not there: motorcycles, streetcars, damage, a view from inside the car.

## Test it

`game({ action: "playtest", steps: [ { ride: "car", keys: [ "w" ], seconds: 3 }, { keys: [ "w", "a" ], seconds: 2 }, { keys: [ "e" ], seconds: 0.3 } ] })`: `ride` stands the player beside the nearest car, presses E and drives. Also with "bike", "skateboard", "helicopter" or "plane". The answer says in `rode` whether the player got in. Never move the player or the cars to test this.
