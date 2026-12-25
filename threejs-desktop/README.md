# three.js Local Agent Panel: desktop app (Windows)

The [three.js Local Agent Panel](../threejs/) in its own window, built with Electron. The app runs the
panel's own server (`threejs/server.mjs`) inside its process and opens the panel page on it. The panel
itself is unchanged, and `node threejs/server.mjs` still works the same as before.

- Own window and taskbar icon, titled "three.js Local Agent Panel".
- One copy at a time: opening it again brings the running window to the front.
- Uses port 8870 when it is free, else the first free one of 8871-8879 (8871 while the web panel runs), so the
  panel's saved settings, which belong to one port, are kept between launches. A random port is the last resort.
- Closing the window stops the server.
- **Humanoit inside the app:** Character mode shows the real [Humanoit](https://github.com/azakhary/humanoit) editor in
  its own view, in the panel's colours (`humanoit-view.mjs`, `humanoit-theme.mjs`). Nothing of Humanoit is bundled, and
  nothing loads until you click **Open the editor here**.
- Links to other sites open in your default browser. Exported games open in an app window.

## Where your files go

A packaged app keeps its own files in `Documents\three.js Local Agent Panel\`:

- `exports\` holds the games you export.
- `models\` holds the GLB/glTF files the agent can load.

Set `THREEJS_PANEL_EXPORTS` or `THREEJS_PANEL_MODELS` to use other folders, for example the repo's
`threejs\exports`. Run from source (`npm start`), the app uses the repo's `threejs\` folders, like the web panel.

The model backend and its settings work the same as in the browser. Pick them from the model chip.

## Build

Needs Node 22.12 or later.

```powershell
cd threejs-desktop
npm install
npm start          # run from source
npm run dist       # dist\win-unpacked\, an installer and a portable exe
```

The build bundles a **copy** of `threejs/` (without `out/`, `shots/`, `exports/`, `harness/` and `models/`)
and `shared/agent-core/` (without `*.local.json`). After a change to the panel or to
`model-profiles.json`, run `npm run dist` again.

The outputs:

- `dist\win-unpacked\` is about 425 MB with the Test prompts dataset (about 60 MB); its server is up about 0.4 s
  after launch.
- `dist\threejs-local-agent-panel-<version>-setup.exe` is about 176 MB, an installer that asks whether to install for you only or for everyone.
- `dist\threejs-local-agent-panel-<version>-portable.exe` is about 165 MB, a single file to share.
  It unpacks itself (about 1,000 files, 60 MB of them the dataset) on every launch, which takes about 18 s here.

`npm run icon` redraws `build/icon.png` and `build/icon.ico`.

## Test (headless, no window shown)

```powershell
npm test                                                          # from source
node scripts/test-app.mjs "dist\win-unpacked\three.js Local Agent Panel.exe"
```

`node scripts/test-humanoit.mjs [exe]` checks the Humanoit view with a stand-in editor; `--real --shots <folder>` opens
the real one and saves pictures.

The test runs `threejs/harness/fake-llm.mjs`, so no GPU or model is needed. It sets `THREEJS_APP_TEST=1`,
which keeps the window hidden, renders WebGL in software and logs events to a file. It then checks:

- the port fallback;
- the page title and header;
- that a scripted build finishes with `ok:true` through the app;
- that a second launch exits and reaches the first;
- that closing the window quits the app and frees the port.

Neither exe is code-signed, so Windows SmartScreen warns other users on first run (More info, then Run anyway).

## Licence

MIT, like the rest of the repository (see `../LICENSE`). Built with [Electron](https://www.electronjs.org/) (MIT)
and packaged with [electron-builder](https://www.electron.build/) (MIT). The packaged app includes
Electron's and Chromium's licence files (`LICENSE.electron.txt`, `LICENSES.chromium.html`), and the repo's
`LICENSE.txt` and `NOTICE.txt` (credits for everything bundled, including the CCORE dataset) next to the exe.
