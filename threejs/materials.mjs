// Materials (optional): turn words or a picture into a tiling PBR material with the user's own ComfyUI.
//   words -> picture   MOSS-Image (OpenMOSS, Apache-2.0), or Z-Image Turbo (Tongyi-MAI, Apache-2.0) when that is what
//                      the user has; drawn so its edges meet. Only models whose licence lets anyone share or sell the result.
//   picture -> maps    Comfy Tatami (Comfy-Org, Apache-2.0): colour, bumps, height, roughness, crevice shadow
// The panel ships neither ComfyUI nor the models. Without them make_material does not exist and nothing else changes.
// Finished materials, and the sample pack in materials/, are listed by search_assets (kind "texture") for everybody.
//
// Safety: only a ComfyUI on this PC is used, the graphs are fixed here (a request gives words, a name, a size and a
// picture, never a graph or a file path), and files are served by material name and map name only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MAPS = [ 'basecolor', 'normal', 'height', 'roughness', 'ao' ];
const FILES = [ ...MAPS, 'metal' ]; // Tatami makes no metal map; the sample pack has one where bare metal and rust mix
/** Tatami's roughness has the pattern but hardly the level, so the finish sets it: the map is multiplied by this.
 * Measured on three Poly Haven surfaces: made 0.75 to 0.78, real 0.42 to 0.53. So satin (about 0.5) is the default. */
export const FINISH = { matte: 1, satin: 0.65, glossy: 0.4, polished: 0.2 };
export const MAX_BATCH = 8;
const MAX_PICTURE = 20 * 1024 * 1024;
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
export const slugOf = ( s ) => String( s || '' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-+|-+$/g, '' ).slice( 0, 60 ).replace( /-+$/, '' );

// map: LoRA, conditioning, VAE and last step, as in Comfy's own Tatami workflow. Roughness and ao have NO last step:
// the "albedo" step would brighten roughness and the "depth" step would turn ao inside out.
const WIRING = {
	basecolor: { cond: 'albedo', vae: 'albedo', post: 'albedo' },
	roughness: { cond: 'albedo', vae: 'albedo', post: null, grey: true },
	normal: { cond: 'normals', vae: 'normals', post: 'normals' },
	height: { cond: 'depth', vae: 'depth_log_stage2', post: 'depth', grey: true, deep: true },
	ao: { cond: 'depth', vae: 'depth_log_stage2', post: null, grey: true },
};
const save = ( from, prefix, { grey, deep } = {} ) => ( { class_type: 'SaveImageAdvanced', inputs: { images: from, filename_prefix: prefix, format: 'png', 'format.bit_depth': deep ? '16-bit' : '8-bit', 'format.input_color_space': 'sRGB', 'format.channels': grey ? 'grayscale (1 channel)' : 'RGB (3 channels)' } } );

const AVOID = 'perspective, horizon, vignette, objects, text, watermark, frame, border, strong shadows, glare, blurry, jpeg artifact';

/** Words -> a tiling top-down picture. */
export function textureGraph( f, { prompt, seed, size, prefix } ) {

	if ( f.drawer === 'MOSS-Image' ) return {
		1: { class_type: 'UNETLoader', inputs: { unet_name: f.draw, weight_dtype: 'default' } },
		2: { class_type: 'CLIPLoader', inputs: { clip_name: f.drawText, type: 'moss_image', device: 'default' } },
		3: { class_type: 'VAELoader', inputs: { vae_name: f.drawVae } },
		4: { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: [ '2', 0 ] } },
		5: { class_type: 'CLIPTextEncode', inputs: { text: AVOID, clip: [ '2', 0 ] } },
		6: { class_type: 'SeamlessTiling', inputs: { model: [ '1', 0 ], tile_x: true, tile_y: true } },
		8: { class_type: 'EmptyFlux2LatentImage', inputs: { width: size, height: size, batch_size: 1 } },
		9: { class_type: 'KSampler', inputs: { seed, steps: 25, cfg: 2.5, sampler_name: 'er_sde', scheduler: 'simple', denoise: 1, model: [ '6', 0 ], positive: [ '4', 0 ], negative: [ '5', 0 ], latent_image: [ '8', 0 ] } },
		10: { class_type: 'SeamlessTilingVAE', inputs: { vae: [ '3', 0 ], tile_x: true, tile_y: true } },
		11: { class_type: 'VAEDecode', inputs: { samples: [ '9', 0 ], vae: [ '10', 0 ] } },
		12: save( [ '11', 0 ], prefix ),
	};

	return {
		1: { class_type: 'UNETLoader', inputs: { unet_name: f.draw, weight_dtype: 'default' } },
		2: { class_type: 'CLIPLoader', inputs: { clip_name: f.drawText, type: 'lumina2', device: 'default' } },
		3: { class_type: 'VAELoader', inputs: { vae_name: f.drawVae } },
		4: { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: [ '2', 0 ] } },
		5: { class_type: 'ConditioningZeroOut', inputs: { conditioning: [ '4', 0 ] } },
		6: { class_type: 'SeamlessTiling', inputs: { model: [ '1', 0 ], tile_x: true, tile_y: true } },
		7: { class_type: 'ModelSamplingAuraFlow', inputs: { model: [ '6', 0 ], shift: 3 } },
		8: { class_type: 'EmptySD3LatentImage', inputs: { width: size, height: size, batch_size: 1 } },
		9: { class_type: 'KSampler', inputs: { seed, steps: 8, cfg: 1, sampler_name: 'res_multistep', scheduler: 'simple', denoise: 1, model: [ '7', 0 ], positive: [ '4', 0 ], negative: [ '5', 0 ], latent_image: [ '8', 0 ] } },
		10: { class_type: 'SeamlessTilingVAE', inputs: { vae: [ '3', 0 ], tile_x: true, tile_y: true } },
		11: { class_type: 'VAEDecode', inputs: { samples: [ '9', 0 ], vae: [ '10', 0 ] } },
		12: save( [ '11', 0 ], prefix ),
	};

}

/** Picture (a file in ComfyUI's input folder) -> one map. `tiles` false for a photo whose edges do not meet. */
export function mapGraph( f, map, { image, prefix, tiles = true, photo = false } ) {

	const w = WIRING[ map ];
	return {
		1: { class_type: 'LoadImage', inputs: { image } },
		...( photo ? { 18: { class_type: 'ImageScaleToTotalPixels', inputs: { image: [ '1', 0 ], upscale_method: 'lanczos', megapixels: 1, resolution_steps: 16 } } } : {} ), // a photo can have any size
		2: { class_type: 'UNETLoader', inputs: { unet_name: f.base, weight_dtype: 'default' } },
		3: { class_type: 'SeamlessTiling', inputs: { model: [ '2', 0 ], tile_x: tiles, tile_y: tiles } },
		4: { class_type: 'ModelSamplingAuraFlow', inputs: { model: [ '3', 0 ], shift: 1.73, sampling: 'img_to_img_velocity' } },
		5: { class_type: 'LoraLoaderModelOnly', inputs: { model: [ '4', 0 ], lora_name: f.lora[ map ], strength_model: 1 } },
		6: { class_type: 'ConditioningLoader', inputs: { conditioning_name: f.cond[ w.cond ] } },
		7: { class_type: 'VAELoader', inputs: { vae_name: f.vae[ w.vae ] } },
		8: { class_type: 'SeamlessTilingVAE', inputs: { vae: [ '7', 0 ], tile_x: tiles, tile_y: tiles } },
		9: { class_type: 'VAEEncode', inputs: { pixels: [ photo ? '18' : '1', 0 ], vae: [ '8', 0 ] } },
		10: { class_type: 'BasicGuider', inputs: { model: [ '5', 0 ], conditioning: [ '6', 0 ] } },
		11: { class_type: 'DisableNoise', inputs: {} },
		12: { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } },
		13: { class_type: 'ManualSigmas', inputs: { sigmas: '0.5, 0' } },
		14: { class_type: 'SamplerCustomAdvanced', inputs: { noise: [ '11', 0 ], guider: [ '10', 0 ], sampler: [ '12', 0 ], sigmas: [ '13', 0 ], latent_image: [ '9', 0 ] } },
		15: { class_type: 'VAEDecode', inputs: { samples: [ '14', 0 ], vae: [ '8', 0 ] } },
		...( w.post ? { 16: { class_type: 'MarigoldV2PostProcess', inputs: { image: [ '15', 0 ], prediction: w.post } } } : {} ),
		17: save( [ w.post ? '16' : '15', 0 ], prefix, w ),
	};

}

export const promptFor = ( words ) => `Seamless tileable texture, flat top-down orthographic view of ${ String( words ).trim().replace( /[.\s]+$/, '' ) }. The surface fills the whole frame edge to edge, even soft overcast lighting, no shadows cast from outside, no vignette, no perspective, no objects lying on it, no text. Photo scan for a PBR material, sharp detail.`;

/** The files a ComfyUI offers, picked by name so a subfolder does not matter. { files, missing: [plain words] } */
export function pickFiles( lists ) {

	const find = ( list, re ) => ( list || [] ).find( ( n ) => re.test( String( n ).split( /[\\/]/ ).pop() ) );
	const f = { lora: {}, cond: {}, vae: {} }, missing = [];
	f.base = find( lists.unet, /^qwen_image_edit_2509.*\.safetensors$/i );
	for ( const m of MAPS ) f.lora[ m ] = find( lists.lora, new RegExp( `^comfy_tatami_${ m }\\.safetensors$`, 'i' ) );
	for ( const c of [ 'albedo', 'normals', 'depth' ] ) f.cond[ c ] = find( lists.cond, new RegExp( `^marigold_v2_${ c }_conditioning\\.safetensors$`, 'i' ) );
	for ( const v of [ 'albedo', 'normals', 'depth_log_stage2' ] ) f.vae[ v ] = find( lists.vae, new RegExp( `^marigold_v2_${ v }_vae\\.safetensors$`, 'i' ) );
	if ( ! f.base ) missing.push( 'the Qwen-Image-Edit-2509 model' );
	if ( MAPS.some( ( m ) => ! f.lora[ m ] ) ) missing.push( 'the five Comfy Tatami LoRAs' );
	if ( Object.keys( f.cond ).length < 3 || Object.values( f.cond ).some( ( x ) => ! x ) || Object.values( f.vae ).some( ( x ) => ! x ) ) missing.push( 'the Marigold v2 conditioning and VAE files' );
	const drawers = [
		[ 'MOSS-Image', find( lists.unet, /^moss_image_base.*\.safetensors$/i ), find( lists.clip, /^qwen3\.5_9b.*\.safetensors$/i ), find( lists.vae, /^flux2-vae.*\.safetensors$/i ) ],
		[ 'Z-Image Turbo', find( lists.unet, /^z[-_]image[-_]turbo.*\.safetensors$/i ), find( lists.clip, /^qwen_3_4b.*\.safetensors$/i ), find( lists.vae, /^(z-image-)?ae\.safetensors$/i ) ],
	];
	const d = drawers.find( ( x ) => x.every( Boolean ) );
	if ( d ) [ f.drawer, f.draw, f.drawText, f.drawVae ] = d;
	return { files: f, missing, words: !! d };

}

const pngSize = ( b ) => ( b.length > 24 && b.readUInt32BE( 0 ) === 0x89504e47 ? [ b.readUInt32BE( 16 ), b.readUInt32BE( 20 ) ] : null );
const LOCAL_URL = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

export function createMaterials( { dir, packDir = null, url, gpuLock = () => ( { held: false } ), pause = null, log = () => {}, fetchImpl = fetch, env = process.env, poll = 700 } ) {

	const off = env.THREEJS_MATERIALS === 'off';
	const base = String( url || env.COMFYUI_URL || 'http://127.0.0.1:8188' ).replace( /\/+$/, '' );
	const usable = ! off && LOCAL_URL.test( base );
	const get = async ( p, timeout = 4000 ) => { const r = await fetchImpl( base + p, { signal: AbortSignal.timeout( timeout ) } ); if ( ! r.ok ) throw new Error( `ComfyUI answered ${ r.status }` ); return r; };
	let seen = null; // { at, value }

	async function options( node, input ) {

		const j = await ( await get( '/object_info/' + node, 8000 ) ).json(), v = j[ node ]?.input?.required?.[ input ];
		return Array.isArray( v?.[ 0 ] ) ? v[ 0 ] : v?.[ 1 ]?.options || [];

	}

	/** { available, words (can it draw from words), missing } . Asked again after 10 s, so starting ComfyUI later works. */
	async function status() {

		if ( ! usable ) return { available: false, words: false, missing: [ 'ComfyUI on this PC' ] };
		if ( seen && Date.now() - seen.at < 10000 ) return seen.value;
		let value;
		try {

			await get( '/system_stats', 1500 );
			const nodes = await Promise.all( [ 'MarigoldV2PostProcess', 'SeamlessTiling', 'SaveImageAdvanced' ].map( async ( n ) => !! ( await ( await get( '/object_info/' + n ) ).json() )[ n ] ) );
			const [ unet, lora, cond, vae, clip ] = await Promise.all( [ options( 'UNETLoader', 'unet_name' ), options( 'LoraLoaderModelOnly', 'lora_name' ), options( 'ConditioningLoader', 'conditioning_name' ), options( 'VAELoader', 'vae_name' ), options( 'CLIPLoader', 'clip_name' ) ] );
			const p = pickFiles( { unet, lora, cond, vae, clip } );
			if ( nodes.some( ( x ) => ! x ) ) p.missing.unshift( 'a newer ComfyUI (0.49 or later)' );
			value = { available: ! p.missing.length, words: p.words, missing: p.missing, _files: p.files };

		} catch { value = { available: false, words: false, missing: [ 'ComfyUI running on this PC' ] }; }
		seen = { at: Date.now(), value };
		return value;

	}

	async function runGraph( graph, waitS, cancelled ) {

		const r = await fetchImpl( base + '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { prompt: graph, client_id: 'threejs-panel' } ), signal: AbortSignal.timeout( 15000 ) } );
		const j = await r.json().catch( () => ( {} ) );
		if ( ! r.ok || ! j.prompt_id ) throw new Error( 'ComfyUI refused the job: ' + String( j.error?.message || Object.values( j.node_errors || {} )[ 0 ]?.errors?.[ 0 ]?.details || r.status ).slice( 0, 300 ) );
		const end = Date.now() + waitS * 1000;
		while ( Date.now() < end ) {

			await new Promise( ( ok ) => setTimeout( ok, poll ) );
			if ( cancelled() ) { await fetchImpl( base + '/queue', { method: 'POST', body: JSON.stringify( { delete: [ j.prompt_id ] } ) } ).catch( () => {} ); throw new Error( 'Stopped.' ); }
			const h = ( await ( await get( '/history/' + j.prompt_id, 10000 ) ).json() )[ j.prompt_id ];
			if ( ! h ) continue;
			if ( h.status?.status_str === 'error' ) {

				const m = ( h.status.messages || [] ).find( ( x ) => x[ 0 ] === 'execution_error' )?.[ 1 ]?.exception_message || 'the job failed';
				throw new Error( /out of memory|allocat/i.test( m ) ? 'The graphics card ran out of memory. Close other programs that use it, or unload the local model, and try again.' : 'ComfyUI: ' + m.trim().slice( 0, 300 ) );

			}
			const img = Object.values( h.outputs || {} ).flatMap( ( o ) => o.images || [] )[ 0 ];
			if ( img ) return Buffer.from( await ( await get( '/view?' + new URLSearchParams( { filename: img.filename, subfolder: img.subfolder || '', type: img.type || 'output' } ), 60000 ) ).arrayBuffer() );
			if ( h.status?.completed ) throw new Error( 'ComfyUI finished without a picture.' );

		}
		throw new Error( `ComfyUI did not finish within ${ waitS } s.` );

	}

	// One failure in the December test was a passing memory-manager error, so a map gets a second try.
	async function twice( make, cancelled ) { try { return await make(); } catch ( e ) { if ( cancelled() || /memory|refused|Stopped/.test( e.message ) ) throw e; log( `[materials] again after: ${ e.message }` ); return await make(); } }

	async function upload( name, png ) {

		const fd = new FormData();
		fd.append( 'image', new Blob( [ png ], { type: 'image/png' } ), name ); fd.append( 'overwrite', 'true' );
		const r = await fetchImpl( base + '/upload/image', { method: 'POST', body: fd, signal: AbortSignal.timeout( 30000 ) } );
		if ( ! r.ok ) throw new Error( `ComfyUI did not take the picture (${ r.status }).` );
		const j = await r.json(); return ( j.subfolder ? j.subfolder + '/' : '' ) + j.name;

	}

	let job = null;
	const pub = () => ( job ? { id: job.id, state: job.state, step: job.step, done: job.done, total: job.total, materials: job.items.map( ( m ) => m.slug ), error: job.error, note: job.note, seconds: Math.round( ( ( job.end || Date.now() ) - job.at ) / 1000 ) } : { state: 'idle' } );
	const busy = () => job?.state === 'working';

	/** Start a batch: [ { name, describe | picture (PNG/JPEG/WebP buffer), metal, seed, tiles } ]. All pictures first, then map by map, so each model loads once. */
	async function start( items, { size = 1024, model = null } = {} ) {

		if ( busy() ) return { ok: false, error: 'A material is already being made.' };
		const st = await status();
		if ( ! st.available ) return { ok: false, error: `Needs ${ st.missing.join( ', ' ) }.` };
		if ( ! Array.isArray( items ) || ! items.length ) return { ok: false, error: 'Say which materials to make.' };
		if ( items.length > MAX_BATCH ) return { ok: false, error: `At most ${ MAX_BATCH } materials at a time.` };
		if ( ! [ 1024, 2048 ].includes( size ) ) return { ok: false, error: 'size is 1024 or 2048.' };
		const list = [];
		for ( const it of items ) {

			const slug = slugOf( it?.name );
			if ( ! SLUG.test( slug ) ) return { ok: false, error: 'Give every material a name.' };
			if ( list.some( ( x ) => x.slug === slug ) ) return { ok: false, error: `Two materials are called "${ it.name }".` };
			if ( packDir && fs.existsSync( path.join( packDir, slug ) ) ) return { ok: false, error: `"${ it.name }" is in the sample pack. Choose another name.` };
			if ( ! it.picture && ! String( it.describe || '' ).trim() ) return { ok: false, error: `Describe "${ it.name }", or give a picture.` };
			if ( ! it.picture && ! st.words ) return { ok: false, error: 'This ComfyUI cannot draw from words (MOSS-Image or Z-Image Turbo is missing). Attach a picture of the surface instead.' };
			if ( it.picture && it.picture.length > MAX_PICTURE ) return { ok: false, error: 'That picture is too big (limit 20 MB).' };
			list.push( { slug, name: String( it.name ).trim().slice( 0, 80 ), describe: String( it.describe || '' ).trim().slice( 0, 600 ), picture: it.picture || null, metal: it.metal === true, finish: Object.hasOwn( FINISH, it.finish ) ? it.finish : undefined, tiles: it.picture ? it.tiles === true : true, seed: Number.isInteger( it.seed ) && it.seed >= 0 ? it.seed : crypto.randomInt( 2 ** 31 ) } );

		}
		const g = gpuLock();
		if ( g.held ) return { ok: false, error: `The graphics card is in use by ${ g.holder || 'another job' }. Try again when it is free.` };
		job = { id: crypto.randomUUID(), state: 'working', step: 'Getting ready', done: 0, total: list.filter( ( x ) => ! x.picture ).length + list.length * MAPS.length, items: list, at: Date.now() };
		work( job, st._files, size, model );
		return { ok: true, ...pub() };

	}

	async function work( j, f, size, model ) {

		const cancelled = () => j.cancel === true, step = ( s ) => { j.step = s; };
		let resume = null;
		const tmp = path.join( dir, '.tmp-' + j.id );
		try {

			if ( pause && model ) { step( 'Unloading the chat model' ); const p = await pause( model ); resume = p?.resume || null; if ( p?.note ) j.note = p.note; }
			fs.mkdirSync( tmp, { recursive: true } );
			for ( const m of j.items ) {

				if ( m.picture ) m.png = m.picture;
				else { step( `Drawing ${ m.name }` ); m.png = await twice( () => runGraph( textureGraph( f, { prompt: promptFor( m.describe ), seed: m.seed, size, prefix: `threejs-panel/${ m.slug }_picture` } ), 600, cancelled ), cancelled ); j.done ++; }
				m.input = await upload( `threejs-panel_${ m.slug }.png`, m.png );
				fs.mkdirSync( path.join( tmp, m.slug ) );
				fs.writeFileSync( path.join( tmp, m.slug, 'picture.png' ), m.png );

			}
			for ( const map of MAPS ) for ( const m of j.items ) {

				step( `${ m.name }: ${ map }` );
				const png = await twice( () => runGraph( mapGraph( f, map, { image: m.input, prefix: `threejs-panel/${ m.slug }_${ map }`, tiles: m.tiles, photo: !! m.picture } ), 600, cancelled ), cancelled );
				if ( ! pngSize( png ) ) throw new Error( `The ${ map } map is not a PNG.` );
				fs.writeFileSync( path.join( tmp, m.slug, map + '.png' ), png );
				m.size = pngSize( png ); j.done ++;

			}
			for ( const m of j.items ) {

				const out = path.join( dir, m.slug );
				fs.writeFileSync( path.join( tmp, m.slug, 'material.json' ), JSON.stringify( { name: m.name, describe: m.describe || undefined, metal: m.metal, finish: m.finish, tiles: m.tiles, size: m.size, seed: m.picture ? undefined : m.seed, made: new Date().toISOString().slice( 0, 10 ), made_with: m.picture ? 'Comfy Tatami' : `${ f.drawer } + Comfy Tatami` }, null, 1 ) );
				fs.rmSync( out, { recursive: true, force: true } );
				fs.renameSync( path.join( tmp, m.slug ), out );

			}
			step( 'Finished' );

		} catch ( e ) { j.error = String( e.message || e ).slice( 0, 400 ); }
		finally {

			fs.rmSync( tmp, { recursive: true, force: true } );
			for ( const m of j.items ) { delete m.png; delete m.picture; }
			if ( resume ) {

				step( 'Loading the chat model again' );
				await fetchImpl( base + '/free', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { unload_models: true, free_memory: true } ), signal: AbortSignal.timeout( 10000 ) } ).catch( () => {} );
				const r = await resume().catch( ( e ) => ( { ok: false, error: e.message } ) );
				if ( ! r?.ok ) j.note = 'The chat model did not come back by itself: ' + ( r?.error || 'start it again in the model picker' );

			}
			j.end = Date.now(); j.state = j.error ? 'failed' : 'ready';
			log( `[materials] ${ j.items.map( ( m ) => m.slug ).join( ', ' ) }: ${ j.state }${ j.error ? ' (' + j.error + ')' : '' } in ${ Math.round( ( j.end - j.at ) / 1000 ) } s` );

		}

	}

	// ---- the library: the sample pack and what the user made ----
	const roots = () => [ [ 'pack', packDir ], [ 'mine', dir ] ].filter( ( [ , d ] ) => d && fs.existsSync( d ) );
	function read( slug ) {

		if ( ! SLUG.test( slug ) ) return null;
		for ( const [ from, d ] of roots() ) {

			let meta; try { meta = JSON.parse( fs.readFileSync( path.join( d, slug, 'material.json' ), 'utf8' ) ); } catch { continue; }
			const files = {};
			for ( const m of FILES ) { const f = [ 'png', 'jpg' ].map( ( x ) => path.join( d, slug, `${ m }.${ x }` ) ).find( ( x ) => fs.existsSync( x ) ); if ( f ) files[ m ] = f; }
			if ( files.basecolor ) return { slug, from, ...meta, files };

		}
		return null;

	}
	const list = () => { const out = new Map(); for ( const [ , d ] of roots() ) for ( const n of fs.readdirSync( d ) ) if ( ! out.has( n ) ) { const r = read( n ); if ( r ) out.set( n, r ); } return [ ...out.values() ]; };
	const fileFor = ( slug, map ) => ( FILES.includes( map ) ? read( slug )?.files[ map ] || null : null );
	const urls = ( slug ) => { const m = read( slug ); if ( ! m ) return null; const u = ( k ) => ( m.files[ k ] ? `/api/materials/file/${ slug }/${ k }?v=${ Math.round( fs.statSync( m.files[ k ] ).mtimeMs ) }` : undefined ); return { url: u( 'basecolor' ), normal_url: u( 'normal' ), rough_url: u( 'roughness' ), ao_url: u( 'ao' ), height_url: u( 'height' ), metal_url: u( 'metal' ), metres: m.metres, metalness: m.metal ? 1 : 0, roughness: FINISH[ m.finish ] || ( m.from === 'pack' ? 1 : FINISH.satin ) }; };

	return { status: async () => { const { _files, ...s } = await status(); return s; }, start, job: pub, cancel: () => { if ( busy() ) job.cancel = true; return pub(); }, list, read, fileFor, urls, _wait: async () => { while ( busy() ) await new Promise( ( r ) => setTimeout( r, 50 ) ); return pub(); } };

}

/** /api/materials routes. Only the panel's own page on this PC. */
export async function handleMaterials( materials, req, res, url, { send, readBody, serveFile, local } ) {

	const p = url.pathname;
	if ( ! local( req ) ) return send( res, 403, { error: 'only the panel on this PC' } );
	if ( req.method === 'GET' ) {

		const m = /^\/api\/materials\/file\/([a-z0-9-]+)\/(\w+)$/.exec( p );
		if ( m ) { const f = materials.fileFor( m[ 1 ], m[ 2 ] ); return f ? serveFile( res, f ) : send( res, 404, { error: 'not found' } ); }
		if ( p === '/api/materials' ) return send( res, 200, { ...await materials.status(), count: materials.list().length } );
		if ( p === '/api/materials/job' ) return send( res, 200, materials.job() );
		return send( res, 404, { error: 'not found' } );

	}
	if ( req.method !== 'POST' ) return send( res, 405, { error: 'POST only' } );
	if ( req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
	if ( p === '/api/materials/cancel' ) return send( res, 200, materials.cancel() );
	if ( p !== '/api/materials/make' ) return send( res, 404, { error: 'not found' } );
	const b = JSON.parse( String( await readBody( req, 60 * 1024 * 1024 ) ) || '{}' );
	const items = ( Array.isArray( b.materials ) ? b.materials : [] ).map( ( m ) => {

		const pic = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec( String( m?.picture || '' ) );
		return { name: m?.name, describe: m?.describe, metal: m?.metal, finish: m?.finish, tiles: m?.tiles, picture: pic ? Buffer.from( pic[ 2 ], 'base64' ) : null };

	} );
	return send( res, 200, await materials.start( items, { size: b.size || 1024, model: Number.isInteger( b.model?.port ) ? { port: b.model.port, model: String( b.model.model || '' ) } : null } ) );

}
