// Agent loop with a scripted model (no server): every tool's result reaches the model, whatever shape the tool returns.
//   node harness/run.mjs --eval "(await import('/tests/agent-tools.page.js')).testControlsInLoop()"
// Regression (2026-12-20): game {action: "controls"} returned a bare string and the loop crashed in shortJSON().
export async function testControlsInLoop() {

	const agent = window.panel.agent, vp = window.__vp;
	vp.game.mode = 'scene'; // the quick path: "scene mode has no controls"
	const script = [
		{ tool_calls: [ { id: 'c1', type: 'function', function: { name: 'game', arguments: '{"action":"controls"}' } } ] },
		{ content: 'done' },
	];
	let i = 0;
	const realApi = agent.api.bind( agent ), realServer = agent.server;
	agent.server = { ...( agent.server || {} ), online: true };
	agent.api = async () => ( { choices: [ { message: { role: 'assistant', content: '', ...script[ Math.min( i ++, script.length - 1 ) ] } } ], usage: { prompt_tokens: 10, completion_tokens: 5 } } );
	try {

		const run = await agent.run( 'check the controls' );
		const toolMsg = agent.messages.find( ( m ) => m.role === 'tool' );
		return { ok: !! run.ok && /scene mode has no controls/.test( toolMsg?.content || '' ), run_ok: run.ok, error: run.error || null, tool_result: toolMsg?.content?.slice( 0, 120 ) ?? null };

	} finally { agent.api = realApi; agent.server = realServer; }

}
