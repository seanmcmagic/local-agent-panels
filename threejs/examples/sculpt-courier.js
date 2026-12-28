// The Night Courier: an original character made only of numbers (game.sculpt). Run it in run_js with script: 'courier'.
const p = game.sculpt.person( {
	name: 'Courier', height: 1.76, skin: '#efc3a4',
	face: { eyes: '#2f9f8f', brow: '#4a1f24', smile: 0.35, tilt: 5 },
	hair: { color: '#8e2f38', tip: '#e2734a', length: 1.06, bangs: 1.595 },
	wear: [
		{ on: 'torso', name: 'top', from: 1.02, to: 1.462, out: 0.005, color: '#262a38' },
		{ on: 'torso', name: 'trousers', from: 0.835, to: 1.035, out: 0.007, color: '#343b4e' },
		{ on: 'legs', name: 'trouserLeg', from: 0, to: 0.75, out: 0.007, color: '#343b4e' },
		{ on: 'torso', name: 'belt', from: 0.985, to: 1.02, out: 0.014, color: '#7a4a2a' },
		{ on: 'legs', name: 'strap', from: 0.23, to: 0.255, out: 0.013, color: '#7a4a2a', side: 'L' },
	],
	gloves: '#3a2c2a', shoes: { color: '#3b2f33', sole: '#17151b', trim: '#e2a13c', high: 0.40 },
	coat: { color: '#e0a63e', trim: '#f0dfb8', length: 0.42 },
} );
const buckle = new THREE.Mesh( new THREE.BoxGeometry( 0.05, 0.036, 0.012 ), game.sculpt.toon( '#e8d9a8' ) );
buckle.name = 'Courier_buckle'; p.attach( 'Hips', buckle, [ 0, 1.002, 0.100 ] ); game.sculpt.ink( buckle );
for ( const x of [ -0.085, 0.085 ] ) { const pouch = new THREE.Mesh( new THREE.BoxGeometry( 0.05, 0.06, 0.032 ), game.sculpt.toon( '#8a5733' ) ); pouch.name = 'Courier_pouch' + ( x > 0 ? 'L' : 'R' ); pouch.rotation.y = x * 4; p.attach( 'Hips', pouch, [ x, 0.982, 0.092 ] ); game.sculpt.ink( pouch ); }
p.speed = 1.4;
onFrame( ( t, dt ) => p.update( dt ) );
game.courier = p;
