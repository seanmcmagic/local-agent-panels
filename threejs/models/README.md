# models/

Put `.glb` / `.gltf` files here (subfolders are fine) and the agent can place them with `add_object` and `type: "model"`.
The folder's contents are not committed. To use another folder, start the server with
`THREEJS_PANEL_MODELS=<folder> node server.mjs`. Only files inside that folder are served.
