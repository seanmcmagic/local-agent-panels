// The agent loop: OpenAI-compatible chat completions with tool calling, the same loop
// as the Unreal panel's local backend (unreal/LocalAgentPanel/Content/Python/local_agent_panel.py).
// Requests go to the page's own server (/llm/...), which forwards them to the chosen backend,
// so the browser never needs CORS from llama.cpp or Strata.

import { toolSchemas, sceneSummary, sceneChecks } from './tools.js';
import { attachmentContent, attachmentRecap } from './attachments.js';
import { planMissing, parsePlan, isBuildTool } from './plan.js';

/** What a look found (placement and flicker lists), kept whole for the saved transcript: the short result cuts them off. */
function lookFindings( name, text ) {

	if ( name !== 'look' && name !== 'progress' ) return {};
	try { const j = JSON.parse( text ), f = {}; for ( const k of [ 'placement', 'flicker', 'scale', 'findings' ] ) if ( Array.isArray( j[ k ] ) && j[ k ].length ) f[ k ] = j[ k ]; if ( j.stage_check?.new_findings?.length ) f.new_at_stage = j.stage_check.new_findings; return Object.keys( f ).length ? { findings: f } : {}; } catch { return {}; }

}

/** Open flicker and placement findings, kept through a compaction so the model does not forget them. */
function openFindings( vp ) { try { return sceneChecks( vp, { remember: false } ).all.slice( 0, 12 ).map( ( f ) => f.line ); } catch { return []; } }
import { contextBudget, shouldCompact, compactMessages, compactNotice, fillText, stageStall, stallVars } from '/shared/agent-core/compact.mjs';

export const SYSTEM = [
	'You are the agent inside a three.js scene builder. The user watches the scene appear live and may not be technical.',
	'You build the scene with tools. Units are metres, Y is up, the ground is y = 0, rotations are in degrees.',
	'Shapes are centred on their position: a box of height h resting on the ground has y = h/2 (or pass on_ground: true).',
	'Build a whole stage per call: one run_js per stage with all of that stage\'s objects (up to about 150 lines). Use add_object or modify_object only for a single quick fix.',
	'Start with get_scene. Give every object a unique descriptive name. The scene already has soft ambient light from an environment map; add a directional_light for shadows and mood if the scene needs it.',
	'Before each batch of tool calls, write ONE short plain-English sentence for the user about what you are making next (for example: "Now the lighthouse tower, white with red stripes."). No code, tool names or coordinates in these sentences.',
	'Call look to check your work and fix what is wrong, including the warnings look returns. Your last look is the hero shot: camera low (look with camera_position), the subject filling about half the picture (subject_share 0.4 to 0.6).',
	'Then reply in two or three short sentences: what you built, what you checked by looking at the picture, and what you only checked by numbers (positions, counts) without seeing it.',
	'If it is a game, play it yourself with game action "playtest" after each gameplay stage and fix what you saw. When unsure of a three.js class or property, use the docs tool.',
	'Guides: call skill(name) to read one before building something you are unsure about. Available:',
].join( ' ' );

/** The system prompt with the skills index appended (one short line per skill). */
function replyLimit( cap, budget, used ) {

	if ( ! budget ) return cap;
	return Math.max( 2048, Math.min( cap, budget - ( used || 0 ) - 1024 ) );

}

export function buildSystem( skills = [], extra = '' ) {

	const own = skills.filter( ( k ) => k.source === 'panel' );
	const groups = { deck: 'short how-to guides (load one by name when it matches)', 'cloudai-x': 'three.js API reference', gamedev: 'game design and web games', humanoit: 'Character mode only (Humanoit workflows)', local: 'local' };
	const lines = own.map( ( k ) => `- ${ k.name }: ${ k.description }` );
	for ( const [ src, label ] of Object.entries( groups ) ) {

		const names = skills.filter( ( k ) => k.source === src ).map( ( k ) => k.name );
		if ( names.length ) lines.push( `- ${ label }: ${ names.join( ', ' ) }` );

	}

	return SYSTEM + '\n' + lines.join( '\n' ) + ( extra ? '\n' + extra : '' );

}

function shortJSON( v, n = 120 ) {

	const s = typeof v === 'string' ? v : JSON.stringify( v );
	return s.length > n ? s.slice( 0, n - 1 ) + '…' : s;

}

/**
 * How much stands in the scene: things in different places, and saved scripts. Moving one thing about does not raise it, nor do
 * copies stacked in one spot, so a rising count means the build is getting somewhere.
 */
function builtSoFar( vp ) {

	if ( ! vp?.contentRoots ) return 0;
	const at = new Set(), add = ( o, deep ) => { if ( o.visible === false || at.size > 5000 ) return; const e = o.matrixWorld.elements; at.add( [ e[ 12 ], e[ 13 ], e[ 14 ] ].map( ( n ) => n.toFixed( 1 ) ).join() ); if ( deep < 2 && ! o.userData.source ) for ( const c of o.children ) add( c, deep + 1 ); };
	vp.scene.updateMatrixWorld();
	for ( const o of vp.contentRoots() ) add( o, 0 );
	return at.size + ( vp.game?.scripts?.size || 0 );

}

export class Agent {

	/**
	 * @param {object} o
	 * @param {Array} o.tools        registry from buildTools()
	 * @param {() => object} o.settings  { base, model, thinking, rounds, vision, temperature }
	 * @param {object} o.ui          callbacks: user(text), agent(text), info(text), error(text),
	 *                               toolStart(tool, args) -> handle, toolEnd(handle, {ok, text, image, error}),
	 *                               context(used, total), busy(bool)
	 */
	constructor( { tools, settings, ui, system = () => SYSTEM, vp = null, coreText = null } ) {

		this.tools = tools;
		this.system = system;
		this.vp = vp;             // for the scene summary and the progress note when compacting
		this.coreText = coreText; // shared/agent-core/prompts.json
		this.byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
		this.settings = settings;
		this.ui = ui;
		this.reset();

	}

	reset() {

		this.messages = [ { role: 'system', content: this.system() } ];
		this.pendingNotes = [];  // told to the model with the next message (e.g. the user pressed undo)
		this.requests = [];      // the user's requests this chat, for compaction
		this.recent = [];        // last tool results, for compaction
		this.used = 0;
		this.log = [];       // every model round and tool call, for the harness
		this.stopFlag = false;
		this.busy = false;

	}

	stop() { this.stopFlag = true; this.abort?.abort(); }

	/** A sentence from shared/agent-core/prompts.json, with {placeholders} filled, so every panel says the same. */
	say( key, vars = {} ) {

		const t = this.coreText?.[ key ];
		if ( ! t ) throw new Error( `prompts.json has no "${ key }"` );
		return fillText( t, vars );

	}

	/**
	 * Ask the model to bring its progress note up to date (ticks on finished stages), as a side request that
	 * reuses the prompt cache. Used before compacting, because the note is all the model keeps.
	 */
	async refreshProgress( run ) {

		if ( ! this.vp?.progress ) return;
		const s = this.settings();
		try {

			const resp = await this.api( '/chat/completions', {
				model: this.server?.model || s.model || 'local',
				messages: [ ...this.messages, { role: 'user', content: this.say( 'progress_refresh' ) } ],
				tools: toolSchemas( this.tools ), tool_choice: 'none', temperature: 0.2, max_tokens: 1500,
				chat_template_kwargs: { enable_thinking: false },
			} );
			const text = String( resp.choices?.[ 0 ]?.message?.content || '' ).replace( /<think>[\s\S]*?<\/think>/g, '' ).trim();
			if ( /\[[ xX]\]/.test( text ) ) {

				this.vp.progress = text.slice( 0, 8000 );
				this.progressRound = run.rounds.length;
				( run.progressRefreshes ??= [] ).push( { round: run.rounds.length, completion_tokens: resp.usage?.completion_tokens } );

			}

		} catch ( e ) { /* keep the old note */ }

	}

	/**
	 * Three short next requests the user might send, from the model. The request starts with exactly the
	 * messages and tools of the turn that just ended, so llama.cpp reuses its prompt cache and only the
	 * question and a ~60-token answer are new (so the server can reuse its prompt cache).
	 */
	async suggestNext( n = 3 ) {

		if ( this.busy || this.messages.length < 3 ) return [];
		const s = this.settings();
		const body = {
			model: this.server?.model || s.model || 'local',
			messages: [ ...this.messages, { role: 'user', content: this.say( 'suggest_next', { n } ) } ],
			tools: toolSchemas( this.tools ),
			tool_choice: 'none',
			temperature: 0.7,
			max_tokens: 200,
			chat_template_kwargs: { enable_thinking: false },
		};
		const t0 = performance.now();
		const resp = await this.api( '/chat/completions', body );
		const text = String( resp.choices?.[ 0 ]?.message?.content || '' ).replace( /<think>[\s\S]*?<\/think>/g, '' );
		let list = [];
		try { list = JSON.parse( text.slice( text.indexOf( '[' ), text.lastIndexOf( ']' ) + 1 ) ); } catch {}
		list = ( Array.isArray( list ) ? list : [] ).filter( ( x ) => typeof x === 'string' && x.trim() ).map( ( x ) => x.trim().slice( 0, 90 ) ).slice( 0, n );
		this.lastSuggest = { s: + ( ( performance.now() - t0 ) / 1000 ).toFixed( 2 ), usage: resp.usage, timings: resp.timings, list };
		return list;

	}

	/** Plan mode: one small request before the build. The messages begin like those of the build, so the server reads them only once. */
	async askFirst( text, instruction ) {

		const s = this.settings(), t0 = performance.now(); if ( this.messages[ 0 ]?.role === 'system' ) this.messages[ 0 ].content = this.system();
		const content = attachmentContent( text, this.nextAttachments || [] ), ask = { type: 'text', text: instruction };
		const resp = await this.api( '/chat/completions', { model: this.server?.model || s.model || 'local', messages: [ ...this.messages, { role: 'user', content: Array.isArray( content ) ? [ ...content, ask ] : `${ content }\n\n${ instruction }` } ],
			tools: toolSchemas( this.tools ), tool_choice: 'none', temperature: 0.6, max_tokens: 1600, chat_template_kwargs: { enable_thinking: false } } );
		const reply = String( resp.choices?.[ 0 ]?.message?.content || '' ); this.lastAsk = { s: + ( ( performance.now() - t0 ) / 1000 ).toFixed( 2 ), usage: resp.usage, timings: resp.timings, reply };
		return reply;

	}

	/** The compacted history (shared/agent-core), from the requests, progress note and scene. */
	compacted( kind ) {

		const sum = this.vp ? sceneSummary( this.vp, 120 ) : null;
		// What must not be lost comes first: the state is cut at 8,000 characters and a big scene's object list alone is longer.
		const state = sum ? JSON.stringify( { ...( ( open ) => ( open.length ? { open_findings: open } : {} ) )( openFindings( this.vp ) ),
			...( this.vp.layout?.zones?.length ? { layout: this.vp.layout.zones.map( ( z ) => `${ z.name } ${ z.kind } x ${ z.x } z ${ z.z } w ${ z.w } d ${ z.d } y ${ z.y }` ) } : {} ),
			...( this.vp.looks?.length ? { asset_looks_in_use: this.vp.looks } : {} ),
			scripts: [ ...( this.vp.game?.scripts?.keys() || [] ) ], object_count: sum.count,
			objects: sum.objects.map( ( o ) => ( { name: o.name, type: o.shape || o.type, position: o.position, world_box: o.world_box } ) ) } ) : '';
		return compactMessages( { system: this.system(), request: this.requests.join( '\n\nThen: ' ), progress: this.vp?.progress || '', state, recent: this.recent, text: this.coreText, kind } );

	}

	/** "Continue in a new session": a fresh chat that starts from the progress note; the scene stays. */
	async continueFresh() {

		if ( this.busy || ! this.coreText ) return null;
		const requests = this.requests, progress = this.vp?.progress;
		const msgs = this.compacted( 'continue' );
		this.reset();
		this.requests = requests;
		if ( this.vp ) this.vp.progress = progress;
		this.messages = [ msgs[ 0 ] ];
		const s = this.settings();
		s.continuing = true;
		try { return await this.run( msgs[ 1 ].content, { display: compactNotice( progress || '', 'continue' ) } ); } finally { s.continuing = false; }

	}

	async api( path, body, { root = false } = {} ) {

		const s = this.settings();
		this.abort = new AbortController();
		// /llm forwards to <base><path>; /llmroot to the server root (base without /v1).
		const r = await fetch( ( root ? '/llmroot' : '/llm' ) + path + '?base=' + encodeURIComponent( s.base ), {
			method: body ? 'POST' : 'GET',
			headers: { 'Content-Type': 'application/json' },
			body: body ? JSON.stringify( body ) : undefined,
			signal: this.abort.signal,
		} );
		const text = await r.text();
		if ( ! r.ok ) throw new Error( `${ r.status } from ${ s.base }${ path }: ${ text.slice( 0, 300 ) }` );
		return JSON.parse( text );

	}

	/** Ask the server what it is: model id, context window, and whether it can see images. */
	async probe() {

		const s = this.settings();
		const info = { online: false, model: s.model || '', ctx: 0, vision: null };
		const models = await this.api( '/models' );
		const first = ( models.data || [] )[ 0 ] || {};
		info.online = true;
		info.model = s.model || first.id || 'local';
		info.ctx = ( first.meta || {} ).n_ctx || first.max_model_len || 0;
		try {

			// llama.cpp answers /props on the server root (not under /v1).
			const props = await this.api( '/props', null, { root: true } );
			if ( props.modalities ) info.vision = !! props.modalities.vision;
			info.ctx = info.ctx || props.default_generation_settings?.n_ctx || 0;

		} catch { /* not llama.cpp: leave vision unknown */ }
		// LM Studio and Ollama say the loaded model's window on their own APIs.
		if ( ! info.ctx ) try {

			const lm = await this.api( '/api/v1/models', null, { root: true } );
			const all = ( lm.models || [] ).flatMap( ( m ) => ( m.loaded_instances || [] ).map( ( i ) => ( { id: i.id, key: m.key, ctx: i.config?.context_length } ) ) );
			info.ctx = ( all.find( ( x ) => x.id === info.model || x.key === info.model ) || all[ 0 ] )?.ctx || 0;

		} catch { /* not LM Studio */ }
		if ( ! info.ctx ) try {

			const ps = await this.api( '/api/ps', null, { root: true } );
			info.ctx = ( ( ps.models || [] ).find( ( m ) => m.name === info.model || m.model === info.model ) || ( ps.models || [] )[ 0 ] )?.context_length || 0;

		} catch { /* not Ollama */ }

		this.server = info;
		return info;

	}

	/**
	 * @param {string} text      what the model receives
	 * @param {object} [o]
	 * @param {string} [o.display]  what the chat shows (defaults to text)
	 */
	async run( text, { display, image, planOnly = false, attachments = this.nextAttachments || [] } = {} ) {

		const pics = attachments.filter( ( a ) => a.kind === 'image' ).map( ( a ) => a.url );
		if ( pics.length ) this.lastPictures = pics; // make_material may turn one into a material, also in a later message
		this.nextAttachments = null; // set by the composer: documents and pictures for the next request (js/attachments.js)

		if ( this.busy ) throw new Error( 'already running' );
		const s = this.settings();
		this.busy = true;
		this.stopFlag = false;
		this.ui.busy( true );
		this.ui.user( display ?? text );
		if ( this.messages[ 0 ]?.role === 'system' ) this.messages[ 0 ].content = this.system();
		if ( ! s.continuing ) this.requests.push( text + attachmentRecap( attachments ) );
		this.lastError = null; this.progressRound = this.progressRound ?? 0;
		const notes = this.pendingNotes.splice( 0 );
		const said = notes.length ? `(${ notes.join( ' ' ) })\n\n${ text }` : text;
		// A reference picture the user attached (Character mode "Build from my picture"): sent once, with the request.
		this.messages.push( { role: 'user', content: image ? [ { type: 'text', text: said }, { type: 'text', text: 'Reference picture from the user (build the character by eye from it):' }, { type: 'image_url', image_url: { url: image } } ] : attachmentContent( said, attachments ) } );
		this.ui.turnStart?.();
		const run = { request: text, ...( attachments.length ? { attachments: attachments.map( ( a ) => ( { name: a.name, kind: a.kind, ...( a.kind === 'text' ? { chars: a.text.length } : {} ) } ) ) } : {} ), started: new Date().toISOString(), rounds: [], ok: false, ...( this.runTags?.() || {} ) };
		const stall = {}; // stage-stall guard state for this request (shared/agent-core LESSONS #10)
		this.log.push( run );
		const t0 = performance.now();
		const canSee = s.vision === 'on' || ( s.vision === 'auto' && this.server?.vision === true );

		try {

			// "Rounds" counts rounds that brought nothing new: a build that keeps finishing stages or placing things carries
			// on by itself, up to a hard ceiling. It only stops one that goes round in circles.
			const ceiling = Math.max( s.rounds * 10, 300 );
			let ticked = parsePlan( this.vp?.progress || '' ).done, quietSince = 0, built = builtSoFar( this.vp );
			const more = ( i ) => {

				const now = parsePlan( this.vp?.progress || '' ).done;
				const has = builtSoFar( this.vp );
				if ( now > ticked || has > built ) { quietSince = i; if ( i >= s.rounds ) run.extended = i; }
				if ( has > built ) { built = has; if ( stall.since != null ) stall.since = i; } // the stage guard below: still building is not stuck
				ticked = now;
				return i - quietSince < s.rounds && i < ceiling;

			};
			for ( let i = 0; more( i ); i ++ ) {


				if ( this.stopFlag ) { this.ui.info( 'Stopped.' ); break; }
				const body = {
					model: this.server?.model || s.model || 'local',
					messages: this.messages,
					tools: toolSchemas( this.tools ),
					temperature: s.temperature,
					// Reply limit: up to 12K tokens (a few hundred lines of code), but never more than the room
					// left in the context budget, so a long reply cannot overflow it.
					max_tokens: replyLimit( s.maxTokens || 12288, contextBudget( s.contextPreset, this.server?.ctx || 0 ), this.used ),
				};
				if ( ! s.thinking ) body.chat_template_kwargs = { enable_thinking: false };
				const t1 = performance.now();
				let resp;
				try {

					resp = await this.api( '/chat/completions', body );

				} catch ( e ) {

					// A reply cut off at the output limit leaves a half-written tool call that the server
					// cannot parse. That is recoverable: tell the model and let it send smaller pieces.
					const cut = /parse tool call|missing closing quote|unexpected end|invalid string/i.test( String( e.message || e ) );
					if ( ! cut || ( run.cutoffs = ( run.cutoffs || 0 ) + 1 ) > 3 ) throw e;
					run.rounds.push( { model_s: + ( ( performance.now() - t1 ) / 1000 ).toFixed( 2 ), cutoff: true, tools: [] } );
					this.messages.push( { role: 'user', content: this.say( 'cutoff', { max_tokens: body.max_tokens } ) } );
					this.ui.info( this.say( 'cutoff_notice' ) );
					continue;

				}
				const rnd = { model_s: + ( ( performance.now() - t1 ) / 1000 ).toFixed( 2 ), usage: resp.usage, timings: resp.timings, tools: [] };
				run.rounds.push( rnd );
				const u = resp.usage || {};
				const budget = contextBudget( s.contextPreset, this.server?.ctx || 0 );
				this.used = ( u.prompt_tokens || 0 ) + ( u.completion_tokens || 0 );
				if ( u.prompt_tokens ) this.ui.context( this.used, budget );

				if ( resp.timings?.prompt_n > 500 && resp.timings.prompt_per_second > 0 ) this.ui.readSpeed?.( this.readSpeed = resp.timings.prompt_per_second );
				const m = resp.choices?.[ 0 ]?.message || {};
				const calls = m.tool_calls || [];
				const keep = { role: 'assistant', content: m.content ?? '' };
				if ( calls.length ) keep.tool_calls = calls;
				this.messages.push( keep );
				const content = String( m.content || '' ).replace( /<think>[\s\S]*?<\/think>/g, '' ).trim();
				rnd.content = content;
				if ( content ) this.ui.agent( content );
				// "Done", but a real place is still silent, or its people stand like posts: said once, then the model finishes.
				if ( ! calls.length && ! planOnly && ! run.last_check && run.rounds.some( ( q ) => q.tools?.length ) ) { const open = this.vp?.stillOpen?.() || []; if ( open.length ) { run.last_check = open; this.messages.push( { role: 'user', content: '[Check by the panel, not from the user] Before you finish, this is still open:\n- ' + open.join( '\n- ' ) + '\nDo it now, then finish with one short summary of the whole build.' } ); continue; } }
				if ( ! calls.length ) { run.ok = true; if ( planOnly ) run.planned = true; break; }

				// Plan first: a round that starts building with no open plan goes back once, unrun, so the user sees the
				// plan before the actions. Once per request; it uses a round of the same budget.
				if ( ! planOnly && ! run.plan_nudged && ! s.noPlanFirst && this.coreText?.plan_first && planMissing( this.vp?.progress || '', calls.map( ( c ) => c.function?.name ) ) ) {

					run.plan_nudged = run.rounds.length;
					rnd.plan_first = true;
					for ( const c of calls ) this.messages.push( { role: 'tool', tool_call_id: c.id || c.function?.name, content: this.say( 'plan_first' ) } );
					this.ui.planAsked?.();
					continue;

				}

				const images = [];
				for ( const c of calls ) {

					const name = c.function?.name;
					if ( planOnly && isBuildTool( name ) ) { this.messages.push( { role: 'tool', tool_call_id: c.id || name, content: 'Not run: the user reads the plan first. Write it with progress now; building starts when they say go.' } ); continue; }
					let args = {};
					try { args = JSON.parse( c.function?.arguments || '{}' ) || {}; } catch ( e ) { args = { __bad_json: String( c.function?.arguments ) }; }
					const tool = this.byName[ name ];
					if ( s.stepDelay > 0 && rnd.tools.length ) await new Promise( ( r ) => setTimeout( r, s.stepDelay ) );
					const handle = this.ui.toolStart( tool, args, name );
					const t2 = performance.now();
					let out;
					try {

						if ( ! tool ) throw new Error( `Unknown tool "${ name }". Tools: ${ Object.keys( this.byName ).join( ', ' ) }` );
						if ( args.__bad_json ) throw new Error( 'The arguments were not valid JSON: ' + shortJSON( args.__bad_json, 200 ) );
						out = await tool.run( args );
						if ( typeof out === 'string' || out == null ) out = { text: String( out ?? '' ) }; // a tool may return plain text
						if ( out.text?.length > 120000 ) out.text = out.text.slice( 0, 120000 ) + ` ... (${ out.text.length - 120000 } more characters left out)`; // whatever went wrong there, the talk goes on
						this.ui.toolEnd( handle, { ok: true, text: out.text, image: out.image } );
						if ( out.image ) images.push( { uri: out.image, caption: out.caption } );

					} catch ( e ) {

						out = { text: `Tool failed: ${ e.message || e }` };
						// The same error again and again means the model is stuck: say so, then stop the loop.
						// Several calls in one reply count once: the model has not seen the first answer yet.
						const e0 = this.lastError?.text === out.text ? this.lastError : ( this.lastError = { text: out.text, n: 0 } ), same = e0.round === run.rounds.length ? e0.n : ++ e0.n;
						e0.round = run.rounds.length;
						if ( same >= 2 ) out.text += '\n' + this.say( 'same_error', { n: same } );
						if ( same >= 6 ) { run.stuck = out.text.slice( 0, 300 ); this.stopFlag = true; }
						this.ui.toolEnd( handle, { ok: false, text: out.text } );

					}

					if ( ! /^Tool failed/.test( out.text ) ) this.lastError = null;
					if ( name === 'progress' ) this.progressRound = run.rounds.length;

					rnd.tools.push( { name, args, s: + ( ( performance.now() - t2 ) / 1000 ).toFixed( 3 ), result: shortJSON( out.text, 600 ), image: !! out.image, ...lookFindings( name, out.text ) } );
					this.recent.push( `${ name }: ${ shortJSON( out.text, 600 ) }` );
					if ( this.recent.length > 6 ) this.recent.shift();
					this.messages.push( { role: 'tool', tool_call_id: c.id || name, content: out.text } );

				}

				if ( planOnly && calls.some( ( c ) => c.function?.name === 'progress' ) && parsePlan( this.vp?.progress || '' ).stages.length ) { run.ok = run.planned = true; break; } // the plan is there: wait for "Build it"

				// Look after look with nothing built in between: each one costs a picture's worth of reading and changes nothing
				// (measured: 12 in a row chasing the framing number). From the third on, say so in the tool result.
				const onlyLooks = calls.length > 0 && calls.every( ( c ) => c.function?.name === 'look' );
				run.lookStreak = onlyLooks ? ( run.lookStreak || 0 ) + 1 : 0;
				if ( run.lookStreak >= 3 && this.coreText?.look_loop ) {

					const last = this.messages.at( - 1 );
					if ( last?.role === 'tool' ) last.content += '\n' + this.say( 'look_loop', { n: run.lookStreak } );
					rnd.look_loop = run.lookStreak;

				}

				if ( canSee ) for ( const { uri, caption } of images ) {

					this.messages.push( { role: 'user', content: [
						{ type: 'text', text: caption || this.sceneCaption?.() || 'Current view of the scene:' },
						{ type: 'image_url', image_url: { url: uri } },
					] } );

				}

				if ( this.runTags?.().mature ) run.mature = true; // an 18+ model that came in on the way
				this.ui.roundEnd?.( run );

				// The model forgets to tick stages. Every 6 rounds without a progress update, remind it in the
				// last tool result; before compacting, update the note for it (it is what we continue from).
				const sinceProgress = run.rounds.length - ( this.progressRound ?? 0 );
				if ( this.vp?.progress && sinceProgress >= 6 && sinceProgress % 6 === 0 ) {

					const last = this.messages.at( - 1 );
					if ( last?.role === 'tool' ) last.content += '\n' + this.say( 'progress_reminder' );

				}

				// Many rounds with no newly ticked stage: nudge once, then stop and hand back to the user.
				const st = stageStall( this.vp?.progress || '', stall, run.rounds.length );
				if ( st === 'warn' ) {

					const last = this.messages.at( - 1 );
					if ( last?.role === 'tool' ) last.content += '\n' + this.say( 'stage_stall', stallVars( this.vp?.progress || '', stall ) );
					run.stage_stall_warned = run.rounds.length;

				} else if ( st === 'stop' ) {

					run.stage_stall_stopped = run.rounds.length;
					this.ui.error( this.say( 'stage_stall_notice', stallVars( this.vp?.progress || '', stall ) ) );
					break;

				}

				if ( this.stopFlag && run.stuck ) {

					this.ui.error( this.say( 'stuck_notice' ) );
					break;

				}

				// Auto-compact at 75% of the budget, then carry on in the same run.
				if ( this.coreText && shouldCompact( this.used, budget ) ) {

					await this.refreshProgress( run );
					const before = this.messages.length;
					this.messages = this.compacted( 'compacted' );
					const c = { round: run.rounds.length, tokens_before: this.used, budget, messages_before: before, messages_after: this.messages.length, progress_chars: ( this.vp?.progress || '' ).length };
					( run.compactions ??= [] ).push( c );
					this.ui.info( compactNotice( this.vp?.progress || '', 'compacted' ) );

				}

			}

			if ( ! run.ok && ! this.stopFlag && ! run.stage_stall_stopped ) {

				const plan = parsePlan( this.vp?.progress || '' ), open = plan.stages.length > plan.done;
				this.ui.info( `Stopped: ${ s.rounds } steps in a row brought nothing new${ run.rounds.length > s.rounds ? ` (${ run.rounds.length } steps in all)` : '' }.${ open ? ' The plan is not finished: press "Keep going" to carry on.' : '' }` );

			}

		} catch ( e ) {

			if ( e.name === 'AbortError' ) this.ui.info( 'Stopped.' );
			else this.ui.error( String( e.message || e ) );
			run.error = String( e.stack || e );

		} finally {

			// Keep the context small: only the newest picture stays in the history.
			let seen = false;
			for ( let k = this.messages.length - 1; k >= 0; k -- ) {

				const mm = this.messages[ k ];
				if ( Array.isArray( mm.content ) ) { if ( seen ) mm.content = '(earlier view image)'; seen = true; }

			}

			run.total_s = + ( ( performance.now() - t0 ) / 1000 ).toFixed( 2 );
			this.busy = false;
			this.ui.busy( false );
			this.ui.turnEnd?.( run );

		}

		return run;

	}

}
