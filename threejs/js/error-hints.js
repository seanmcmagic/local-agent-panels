// Console and tool errors -> one plain line saying what to do. Used by read_console (the guide "errors" has the
// same list with a little more). Ordered: the first pattern that matches a line gives its hint.
export const ERROR_HINTS = [
	[ /setMeshoptDecoder|GLTFLoader.*(DRACO|KTX2)/i, 'Do not load model files in run_js: use search_assets and add_asset.' ],
	[ /AudioContext was not allowed to start|play\(\) failed because the user/i, 'Not a bug: browsers allow sound only after the first click or key press. Use play_sound or game.sfx and tell the user.' ],
	[ /onFrame callback removed after an error/i, 'That animation has stopped. Fix the error named in the same line, then register the onFrame again.' ],
	[ /(\w+) is not defined/, 'Each run_js call starts fresh: variables from earlier calls are gone. Get objects again with byName("Name"), or define the value in this call.' ],
	[ /Cannot read propert(y|ies) of (undefined|null) \(reading '(position|rotation|scale|material|geometry|add|children|visible)'\)/, 'An object was not found: byName() returned nothing. Check the exact name with get_scene.' ],
	[ /Cannot read propert(y|ies) of (undefined|null)/, 'Something you used does not exist yet. Print it first (print(x)) and check names with get_scene.' ],
	[ /THREE\.\w+ is not a constructor|is not a constructor/, 'That class is not in core three.js. Add-ons are loaded with game.addon (guide: addons); never guess a class name.' ],
	[ /await is only valid/, 'Use await only at the top level of run_js or inside an async function: (async () => { ... })().' ],
	[ /Failed to (fetch dynamically imported module|resolve module specifier)|Cannot find module/i, 'Only "three" and "three/addons/..." can be imported, and the path must exist (guide: addons). Nothing can be loaded from the internet.' ],
	[ /Maximum call stack size exceeded/, 'Something calls itself forever, or an object was added inside its own child. Check loops and parent.add(child) order.' ],
	[ /can't be added as a child of itself/i, 'An object was added to itself. Add it to the scene or to a different parent.' ],
	[ /is not a property of THREE\.Mesh(Basic|Lambert|Phong)Material|parameter '\w+' has value of undefined/, 'That material does not have this setting or the value is missing. Use MeshStandardMaterial and pass a real value.' ],
	[ /toFixed is not a function|\.map is not a function/, 'The value is not what you expected (a vector or object, not a number or list). Use v.x, v.y, v.z or v.toArray().' ],
	[ /Computed radius is NaN|NaN/, 'A position or size is not a number. Check the maths that made it (dividing by zero, a missing argument).' ],
	[ /context lost|CONTEXT_LOST|Too many active WebGL contexts/i, 'The graphics card ran out of room: too many or too large textures or objects. Remove some and use smaller pictures.' ],
	[ /Texture marked for update but no image data|Failed to load resource|404/i, 'A file was not found. Pictures and models come from add_asset; do not point at files by path.' ],
	[ /Unexpected token|missing \) after argument list|Unexpected identifier|Invalid or unexpected token|Unexpected end of input/, 'The code has a typing mistake (a bracket, quote or comma). Send shorter code and check every bracket closes.' ],
	[ /is not a function/, 'That function does not exist on this object. Check the spelling in the run-js-cheatsheet guide or with docs.' ],
];

export function hintFor( line ) {

	for ( const [ re, hint ] of ERROR_HINTS ) if ( re.test( line ) ) return hint;
	return '';

}

/** Console lines with a "fix:" line under each distinct problem (one hint per kind, so a repeated error costs one line). */
export function withHints( lines ) {

	const seen = new Set(), out = [];
	for ( const l of lines ) {

		out.push( l );
		const h = /^\[error\]/.test( l ) || /error|failed|not allowed/i.test( l ) ? hintFor( l ) : '';
		if ( h && ! seen.has( h ) ) { seen.add( h ); out.push( '  fix: ' + h ); }

	}

	return out;

}
