# Contributing

Bug reports, fixes and new guides are welcome as issues and pull requests. Keep changes small and say what you
tested and on which engine version. Every panel has offline tests that need no model (see each panel's README);
run the ones for the panel you changed.

## Submitting a build to the gallery

The [gallery](gallery/README.md) shows builds made with the panels, each with what the panel measured on that run.

1. **Make the build** with any panel, local or cloud model.
2. **Press Share this build** under the panel's last reply. Tick *include the full run log* if you want people to
   see every step (it is off by default). The panel writes a folder (three.js: `threejs/shares/`; the Windows app: the
   `shares` folder under *three.js Local Agent Panel* in your Documents; Blender: under *Blender Local Agent Panel*) holding `card.json` and `picture.jpg`, and `run-log.json` if you
   ticked the box. It leaves out your settings and server addresses, replaces paths, keys and your user name with
   `<path>`, `<key>` and `<name>`, and refuses to save if any are still there.
3. **Look at both files.** Change the `title` if you like, and add `credits` for any asset you used that the model
   didn't make (HDRIs, textures, models), with its licence. Don't change the numbers.
4. **Copy the folder** into `gallery/builds/` and run `node gallery/build.mjs`. It checks the folder (fields, file
   sizes, the leak check) and rewrites `gallery/README.md` and `gallery/index.html`.
5. **Open a pull request** with the folder and the two regenerated files. Say which panel, engine version and model
   you used. Leave `"approved": false`; the maintainer sets it when the entry is accepted.

### What the gallery accepts

- No likeness of real, identifiable people. No minors. Nothing sexual.
- Assets whose licence allows sharing a screenshot or clip, credited in the card.
- Real numbers from the run in the picture. One build per folder.

The maintainer approves every entry before it shows in the public lists. The format is in
[gallery/FORMAT.md](gallery/FORMAT.md).
