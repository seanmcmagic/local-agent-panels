// The only bridge between the panel page and the desktop app: place, show and hide the Humanoit editor view.
// The page gets no Node, no other channel and nothing from the editor except the three events below.
const { contextBridge, ipcRenderer } = require( 'electron' );

contextBridge.exposeInMainWorld( 'panelDesktop', {
	humanoit: {
		open: ( theme ) => ipcRenderer.invoke( 'humanoit:open', theme ), // -> { ok, origin, state, error? }
		place: ( rect ) => ipcRenderer.send( 'humanoit:place', rect ), // null = hide
		reload: () => ipcRenderer.send( 'humanoit:reload' ),
		// { type: 'state', state, error? } | { type: 'line', line, again } (the user clicked "Copy instructions") | { type: 'folder', dir }
		onEvent: ( fn ) => { ipcRenderer.on( 'humanoit:event', ( _e, d ) => fn( d ) ); },
	},
} );
