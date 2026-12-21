// A stand-in model server for tests/model-start.test.mjs. No model, no GPU.
//   node fake-model-server.mjs --port P [--name N] [--load-ms 1200]   serves /v1/models: 503 while "loading", then the model
//   node fake-model-server.mjs --stop P                                 asks the server on port P to exit (its "stop command")
import http from 'node:http';
const arg = ( k, d ) => { const i = process.argv.indexOf( '--' + k ); return i > 0 ? process.argv[ i + 1 ] : d; };
if ( arg( 'stop' ) ) {

	await fetch( `http://127.0.0.1:${ arg( 'stop' ) }/quit`, { method: 'POST' } ).catch( () => {} );
	process.exit( 0 );

}
const t0 = Date.now(), loadMs = + arg( 'load-ms', 1200 ), name = arg( 'name', 'fake-model' );
http.createServer( ( req, res ) => {

	if ( req.url === '/quit' ) { res.end( 'bye' ); return setTimeout( () => process.exit( 0 ), 50 ); }
	if ( req.url === '/v1/models' ) {

		const loading = Date.now() - t0 < loadMs;
		res.writeHead( loading ? 503 : 200, { 'Content-Type': 'application/json' } );
		return res.end( JSON.stringify( loading ? { error: { message: 'Loading model' } } : { object: 'list', data: [ { id: name, status: { value: 'loaded' } } ] } ) );

	}
	res.writeHead( 404 ); res.end();

} ).listen( + arg( 'port' ), '127.0.0.1' );
setTimeout( () => process.exit( 0 ), 120000 ); // never outlive a test run
