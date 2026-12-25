// Humanoit's editor in the panel's colours. Humanoit builds its interface from --pg-* CSS variables; this maps the
// panel's own theme onto them from outside (insertCSS). Humanoit's files, name, credits and support links stay as they are.

const COLOR = /^#[0-9a-f]{3,8}$/i;
export const FALLBACK = { base: '#18181b', surface: '#232326', hover: '#2c2c2f', line: '#38383a', border: '#52525b', blue: '#3985ee', ink: '#fafafa', ink2: '#e4e4e7', muted: '#b4b4b5', accent: '#86b4f3', tint: '#1c2636', ok: '#65c5a2', error: '#f58181', warn: '#f7be6c' };

/** The panel's colours as the page reports them; anything that is not a plain hex colour falls back. */
export function cleanTheme( t ) {

	return Object.fromEntries( Object.entries( FALLBACK ).map( ( [ k, v ] ) => [ k, COLOR.test( String( t?.[ k ] ?? '' ).trim() ) ? String( t[ k ] ).trim() : v ] ) );

}

// Rules where Humanoit writes a brown or orange directly instead of using a variable (seen in the editor, dev 25bc126 and
// humanoit.dev on 2026-12-24). A rule that no longer matches simply does nothing: the editor keeps its own colour there.
const leftovers = ( t ) => `
button.primary,.companion-window .modal-bottom .primary{color:#fff !important}
.pg-project-tab.active,.mode[aria-pressed=true],.choose button[aria-pressed=true],.material-select select,.draft-toolbar button[aria-pressed=true],.face-balance button[aria-pressed=true]{border-color:${ t.blue } !important}
.face-balance button[aria-pressed=true]{background:${ t.tint } !important}
.stage-bottom .ref-toggle[aria-pressed=true]{box-shadow:inset 0 0 0 1px ${ t.blue } !important}
.readout.pg-stepper{background:linear-gradient(90deg,${ t.tint } var(--amount),${ t.hover } var(--amount)) !important}
.pg-app-tabs,.pg-project-topbar,.pg-scene-head,.pg-panel-chrome,.pg-editor-shell .pg-floating-panel-head{background:${ t.surface } !important}
.pg-module-head,.tool-panel .skin-panel summary{background:${ t.hover } !important;border-top-color:${ t.line } !important}
.pg-module-head:hover{background:${ t.line } !important}
.pg-project-launcher{background:${ t.base } !important}
.pg-welcome-logo{background:${ t.blue } !important;box-shadow:none !important}
dialog.license-dialog{background:${ t.surface } !important;color:${ t.ink2 } !important}
.license-dialog a{color:${ t.accent } !important}
.license-dialog,.license-dialog button{border-color:${ t.border } !important}
.license-dialog button{background:${ t.hover } !important}
.license-dialog button[value=agree],.pack-message button{background:${ t.blue } !important;color:#fff !important}
.pack-message a{color:${ t.accent } !important}`;

export function themeCSS( theme ) {

	const t = cleanTheme( theme );
	const vars = {
		'--pg-app': t.base, '--pg-panel': t.surface, '--pg-panel-2': t.hover, '--pg-raised': t.hover, '--pg-sunken': t.base,
		'--pg-active': t.line, '--pg-hover': t.line, '--pg-border': t.line, '--pg-border-2': t.line, '--pg-border-3': t.border,
		'--pg-text': t.ink2, '--pg-text-2': t.muted, '--pg-text-3': '#97979d', '--pg-text-4': '#85858c',
		'--pg-accent': t.blue, '--pg-accent-2': t.accent, '--pg-danger': t.error, '--pg-good': t.ok, '--pg-blue': t.accent, '--pg-warn': t.warn,
		'--pg-interface-font': 'Inter, "Segoe UI", system-ui, sans-serif',
	};
	const editor = { '--text': t.ink2, '--faint': '#97979d', '--hair': t.line, '--strong': t.accent, '--soft': t.tint };
	const block = ( o ) => Object.entries( o ).map( ( [ k, v ] ) => `${ k }:${ v } !important` ).join( ';' );
	return `:root{${ block( { ...vars, ...editor } ) }}
dialog.pg-project-list,dialog.pg-project-launcher,dialog.pg-project-modal,dialog.pg-project-modal.pg-coffee-modal{--pg-text-3:#a1a1a8 !important;--pg-text-4:#97979d !important}
html,body,body:has(.pack-message){background:${ t.base } !important}
.pack-message,.pack-message p{color:${ t.ink2 } !important}
${ leftovers( t ) }
::selection{background:${ t.blue }66}`;

}
