# post-processing: bloom, tonemapping and colour grading with a URP Volume (URP only)

## Does this project have it?
get_scene prints the render pipeline. URP: yes, use a Volume. Built-in: no Volume system here; get the
look from lighting, sky, fog and glow instead (guides lighting-and-sky, materials) and stop reading.

## Rules (ideas from Unity's urp-postprocessing skill and CoplayDev unity-mcp, rewritten)
- One global Volume holds the effects. Edit volume.sharedProfile (a saved asset), not volume.profile,
  which makes a hidden copy.
- Each setting only counts once you call .Override(value) on it (that also ticks its box).
- Cameras skip effects unless post-processing is on for them. The panel turns it on for cameras it
  creates; the code below turns it on for every camera.
- Bloom makes bright things glow: it needs HDR (on in URP by default) and something brighter than the
  threshold, such as an "emission" glow. Threshold 0.8-1.0, intensity 0.3-1.5. More looks smeared.
- Tonemapping keeps bright skies and lamps from clipping to white. Neutral keeps colours as set (use it);
  ACES is a darker film look that greys out bright colours (MEASURED: an orange lamp turned grey).
- If nothing changes at all, the URP renderer has no post-processing resources (a pipeline asset made by
  script); the code below fixes that too.
- Check with look view "game": the Game view shows effects through the main camera.

```csharp-urp
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
// One global Volume with bloom, tonemapping, light grading and vignette, saved as an asset.
if (!AssetDatabase.IsValidFolder("Assets/Settings")) AssetDatabase.CreateFolder("Assets", "Settings");
var path = "Assets/Settings/ScenePost.asset";
var profile = AssetDatabase.LoadAssetAtPath<VolumeProfile>(path);
if (profile == null) { profile = ScriptableObject.CreateInstance<VolumeProfile>(); AssetDatabase.CreateAsset(profile, path); }
T Get<T>() where T : VolumeComponent { if (!profile.TryGet<T>(out var c)) c = profile.Add<T>(true); c.active = true; return c; }

var bloom = Get<Bloom>();
bloom.threshold.Override(0.9f); bloom.intensity.Override(0.8f); bloom.scatter.Override(0.65f);
var tone = Get<Tonemapping>();
tone.mode.Override(TonemappingMode.Neutral);
var grade = Get<ColorAdjustments>();
grade.postExposure.Override(0.2f); grade.contrast.Override(12f); grade.saturation.Override(8f);
var vig = Get<Vignette>();
vig.intensity.Override(0.22f); vig.smoothness.Override(0.5f);
EditorUtility.SetDirty(profile);

var go = GameObject.Find("Global Volume") ?? new GameObject("Global Volume");
var vol = go.GetComponent<Volume>() ?? go.AddComponent<Volume>();
vol.isGlobal = true; vol.priority = 1; vol.sharedProfile = profile;

foreach (var cam in Object.FindObjectsByType<Camera>(FindObjectsInactive.Exclude))
    cam.GetUniversalAdditionalCameraData().renderPostProcessing = true;
// A renderer without post-processing resources renders no effects and says nothing: give it the defaults.
var urp = (UniversalRenderPipelineAsset)GraphicsSettings.currentRenderPipeline;
var list = (ScriptableRendererData[])typeof(UniversalRenderPipelineAsset)
    .GetField("m_RendererDataList", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).GetValue(urp);
foreach (var rd in list)
    if (rd is UniversalRendererData ud && ud.postProcessData == null) {
        ud.postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>("Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset");
        ud.SetDirty();   // rebuild the renderer after giving it the resources
        EditorUtility.SetDirty(ud); print("gave renderer " + ud.name + " its post-processing resources");
    }
// Demo only (leave out in a real scene): a glowing lamp and a camera, to see the bloom.
if (Camera.main == null) {
    var lamp = GameObject.CreatePrimitive(PrimitiveType.Sphere); lamp.name = "DemoLamp";
    var m = new Material(Shader.Find("Universal Render Pipeline/Lit"));
    m.SetColor("_BaseColor", new Color(1f, 0.7f, 0.3f)); m.EnableKeyword("_EMISSION"); m.SetColor("_EmissionColor", new Color(1f, 0.7f, 0.3f) * 4f);
    lamp.GetComponent<Renderer>().sharedMaterial = m;
    var c = new GameObject("Main Camera", typeof(Camera)) { tag = "MainCamera" };
    c.transform.position = new Vector3(0, 0.5f, -4); c.transform.LookAt(lamp.transform);
    c.GetComponent<Camera>().GetUniversalAdditionalCameraData().renderPostProcessing = true;
}
print("post-processing on: bloom, Neutral tonemapping, grading, vignette");
```

## Looks
| Look | Change from the code above |
|---|---|
| Warm sunset | grade.colorFilter.Override(new Color(1f, 0.9f, 0.8f)); bloom intensity 1.0 |
| Cold night | postExposure -0.5, colorFilter (0.8, 0.88, 1), vignette 0.35 |
| Film look | tonemapping ACES, postExposure 0.5 (ACES darkens) |
| Bright cartoon | saturation 25, bloom 0.4 |
| Gloomy | saturation -30, contrast 20, vignette 0.4 |

## Check
look view "game". Everything washed out: postExposure too high or bloom intensity above 2. No change at
all: the camera's post-processing is off, or the setting was set without .Override.
