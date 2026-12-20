# camera-framing: aim a camera so the subject fills the shot, and check it in the Game view

## Rules
- The Game view shows the camera tagged MainCamera. create_object kind "camera" tags it for you.
- Frame the SUBJECT, not the whole world: a 500 m sea or ground plane is background. Fit the camera to the
  island, house or arena, and let the ground run off the edges.
- Look from 20 to 35 degrees above the horizon for an overview, 5 to 12 for a dramatic low shot,
  60 to 80 for a map-like top view. Turn 30 to 45 degrees off the subject's front so you see two sides.
- Field of view 40 to 60. Near clip 0.1 to 0.3, far clip a little past the farthest thing you want;
  with a 2 km sea or ground reaching the horizon use 1500 (guide lighting-and-sky).
- The subject should fill about 85% of the frame (width or height, whichever is tighter). A small island
  in a big dark sea looks empty: move closer rather than show more sea.
- Check with look view "game" (that is the shot the player sees). One flat colour means the camera
  is inside something or facing away.

## Fit a camera to the subject (works for any size)
```csharp
// Fit MainCamera to everything except huge flat ground/sea; 28 deg up, 40 deg to the side.
var rs = Object.FindObjectsByType<Renderer>(FindObjectsInactive.Exclude);
var sea = GameObject.CreatePrimitive(PrimitiveType.Plane); sea.name = "Sea"; sea.transform.localScale = new Vector3(50, 1, 50);
var hut = GameObject.CreatePrimitive(PrimitiveType.Cube); hut.name = "Hut"; hut.transform.position = new Vector3(0, 1, 0); hut.transform.localScale = new Vector3(3, 2, 3);
rs = Object.FindObjectsByType<Renderer>(FindObjectsInactive.Exclude);
Bounds? b = null;
foreach (var r in rs) {
    var s = r.bounds.size;
    bool flatHuge = s.y < 0.05f * Mathf.Max(s.x, s.z) && Mathf.Max(s.x, s.z) > 40f;
    if (flatHuge) continue;
    if (b == null) b = r.bounds; else { var t = b.Value; t.Encapsulate(r.bounds); b = t; }
}
var box = b ?? new Bounds(Vector3.zero, Vector3.one * 4);
var camGo = Camera.main != null ? Camera.main.gameObject : new GameObject("MainCamera", typeof(Camera));
camGo.tag = "MainCamera";
var cam = camGo.GetComponent<Camera>();
cam.fieldOfView = 50f;
float radius = Mathf.Max(1f, box.extents.magnitude);
// The bounding sphere just fits the frame, so the subject fills about 85% of it.
float dist = radius / Mathf.Sin(cam.fieldOfView * 0.5f * Mathf.Deg2Rad);
// Pitch 28 = looking down 28 degrees; yaw 220 = standing front-left of the subject.
camGo.transform.position = box.center + Quaternion.Euler(28f, 220f, 0f) * new Vector3(0f, 0f, -dist);
camGo.transform.LookAt(box.center);
cam.nearClipPlane = 0.2f; cam.farClipPlane = dist + radius * 6f;
print("camera at " + camGo.transform.position + " looking at " + box.center + ", distance " + dist.ToString("0.0"));
```
(The first lines make a demo sea and hut; leave them out in a real scene.)

## Final check (do this before you say done)
look view "game", then name up to three defects and fix them: subject smaller than about two thirds of
the frame (move closer), too dark (fix the key light), parts floating or sunk, a part hidden behind
another. Look again after fixing.

## Several shots
Make one camera per shot ("CamOverview", "CamJetty"), keep only one tagged MainCamera, and switch by
moving the tag or setting camera.enabled. Do not stack cameras in the same spot.

## Follow and orbit cameras in a game
A camera that follows a player is a script: see guide player-controls.
