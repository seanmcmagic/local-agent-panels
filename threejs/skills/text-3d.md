---
name: text-3d
description: 3D letters with TextGeometry and game.font (titles, signs, scores in the world), plus RoundedBoxGeometry.
---
# 3D text

`TextGeometry` makes solid letters from a font. Load a font with **`await game.font('helvetiker_bold')`** (bundled,
works offline and in exports). Fonts: `helvetiker_regular`, `helvetiker_bold`, `optimer_regular`, `optimer_bold`,
`gentilis_regular`, `gentilis_bold`, `droid_sans_regular`, `droid_sans_bold`, `droid_serif_regular`,
`droid_serif_bold`, `droid_sans_mono_regular` (Latin letters).

```js
// tested: text
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const font = await game.font( 'helvetiker_bold' );
if ( ! byName( 'sign' ) ) { // a saved script runs again after undo and in the export: make it only once
  const geo = new TextGeometry( 'GAME OVER', { font, size: 0.8, depth: 0.2, curveSegments: 4,
    bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02 } );
  geo.center(); // centre the text on its origin
  const sign = new THREE.Mesh( geo, new THREE.MeshStandardMaterial( { color: '#ffcc33', metalness: 0.3, roughness: 0.4 } ) );
  sign.name = 'sign'; sign.position.set( 0, 2, 0 ); scene.add( sign );
}
if ( ! byName( 'sign_base' ) ) {
  const base = new THREE.Mesh( new RoundedBoxGeometry( 6, 0.6, 1, 4, 0.15 ), new THREE.MeshStandardMaterial( { color: '#3366cc' } ) );
  base.name = 'sign_base'; base.position.set( 0, 0.3, 0 ); scene.add( base );
}
```

`size` is the letter height in metres, `depth` the thickness. Changing text (a score in the world): dispose the old
geometry and make a new one, at most a few times a second: `sign.geometry.dispose(); sign.geometry = new TextGeometry(...)`.
For text that changes every frame (score, timer, health), use HTML in `game.ui` instead (see `make-a-game`): it is
sharper and costs nothing. Text facing the player: `sign.lookAt(camera.position)` in `onFrame`.

`RoundedBoxGeometry( width, height, depth, segments, radius )` is a box with soft edges: buttons, furniture, toys,
cars. Both geometries save with the scene (as triangles).
