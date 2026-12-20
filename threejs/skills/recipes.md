---
name: recipes
description: Ready part lists for common things: trees, rocks, houses, a lighthouse, an island, fences, a campfire.
---
# Recipes (sizes in metres; make each a `group`, then add the parts with `parent`)

These are quick block-outs. For a character, vehicle or hero prop that should look good up close, read the `modeling` guide first.

**Tree** at group position [x, 0, z]: trunk cylinder [0.2, 2] at [0, 1, 0] #6b4423; crown cone [1.2, 3] at [0, 3.3, 0] #3f7a35
(or a sphere [1.3] at [0, 3, 0] for a round tree). Vary the height ±20%.

**Rock:** sphere [0.6] scaled [1.3, 0.7, 1], rotation [0, random, 0], #8a8a85, roughness 0.95, on_ground.

**House** (group): walls box [6, 3, 5] at [0, 1.5, 0] #e8dcc0; roof cone [4.6, 2.2] at [0, 4.1, 0], rotation [0, 45, 0],
scale [1, 1, 0.8], #a0402e (a 4-sided cone is a pyramid: use run_js `new THREE.ConeGeometry(4.6, 2.2, 4)`);
door box [1, 2, 0.1] at [0, 1, 2.55] #5a3a22; windows box [0.9, 0.9, 0.1] at [±1.8, 1.7, 2.55], emissive at night.

**Lighthouse** (group, about 16 m): base cylinder [2.2, 1, 2.6] (radiusTop, height, radiusBottom) at [0, 0.5, 0] #9a9a95;
tower cylinder [1.2, 12, 1.8] at [0, 7, 0] white #f4f4f0 with 2-3 red bands (cylinder [r, 1.2] #c0392b, r a little wider than the tower at that height);
gallery cylinder [1.8, 0.3] at [0, 13.2, 0] #333; lamp room cylinder [1.1, 1.6] at [0, 14.2, 0] glass, emissive #fff2c0;
roof cone [1.4, 1.4] at [0, 15.7, 0] #c0392b. A point_light at [0, 14.2, 0] (intensity 40, #fff2c0) and a spinning beam (see the animate skill).

**Island:** water plane [200, 200] at y = 0, #2f6f9f, roughness 0.15, opacity 0.85; sand cylinder [14, 1, 16] at [0, 0.3, 0] #d9c38f;
grass cylinder [10, 1, 12] at [0, 0.8, 0] #4f8a3c; rocks on the shore; build on top of the grass at y = 1.3.

**Fence:** posts box [0.12, 1, 0.12] every 2 m, rails box [length, 0.08, 0.06] at y = 0.4 and 0.8, #8b6a45. Use run_js for long fences.

**Campfire:** 5 logs cylinder [0.08, 1] rotated [90, angle, 0] in a star; stones (sphere 0.15) in a ring of radius 0.7;
flame cone [0.25, 0.7] emissive #ff7a1a, emissive_intensity 4; point_light #ff8a3a intensity 15 at [0, 0.6, 0]; flicker it (animate skill).

**Village:** 4-7 houses in a loose ring facing the centre (rotation y = angle toward centre), a well in the middle
(cylinder [0.9, 0.9] stone + roof), a dirt path (plane [2, 20] #a08060 at y = 0.01), trees around the outside.
