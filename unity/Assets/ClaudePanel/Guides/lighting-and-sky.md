# lighting-and-sky: sun angle by time of day, a real sky, ambient light and fog

## The sun is a directional light: only its rotation matters
Its position does nothing. Rotation X is the sun's height above the horizon, Y is the compass direction.
| Time | Rotation X | Colour | Intensity |
|---|---|---|---|
| Noon | 50 to 70 | #FFF4E5 | 1.0 to 1.3 |
| Morning / late afternoon | 20 to 35 | #FFE2B8 | 1.0 |
| Golden hour | 10 to 18 | #FFB56B | 0.9 to 1.1 |
| Sunset (a "low sun") | 3 to 8 | #FF8A3D | 0.8 to 1.1 |
| Moonlight | 30 to 50 | #8FA8FF | 0.1 to 0.25 |
X 60 is midday, not sunset. One directional light per scene; turn shadows on (soft).

## A sky that matches: use a procedural skybox, not a flat background colour
A flat Camera.backgroundColor gives a cardboard look and lights nothing. The built-in "Skybox/Procedural"
shader works in Built-in and URP. Set RenderSettings.sun so its sun disc sits where the light points, and the
ambient light comes from the sky colours. Save the material so the scene keeps it.

```csharp
// Sunset: low warm sun, procedural sky, sky-coloured ambient light, light haze.
var sunGo = GameObject.Find("Sun");
if (sunGo == null) { sunGo = new GameObject("Sun"); sunGo.AddComponent<Light>().type = LightType.Directional; }
var sun = sunGo.GetComponent<Light>();
sun.type = LightType.Directional;
sun.color = new Color(1f, 0.54f, 0.24f);   // #FF8A3D
sun.intensity = 1f;
sun.shadows = LightShadows.Soft;
sunGo.transform.rotation = Quaternion.Euler(6f, -40f, 0f);

if (!AssetDatabase.IsValidFolder("Assets/Materials")) AssetDatabase.CreateFolder("Assets", "Materials");
var sky = AssetDatabase.LoadAssetAtPath<Material>("Assets/Materials/Sky.mat");
if (sky == null) { sky = new Material(Shader.Find("Skybox/Procedural")); AssetDatabase.CreateAsset(sky, "Assets/Materials/Sky.mat"); }
sky.SetFloat("_SunSize", 0.06f);
sky.SetFloat("_AtmosphereThickness", 2.2f);          // 1 = clear day, 1.5 = golden, 2.2 = orange sunset
sky.SetColor("_SkyTint", new Color(0.5f, 0.5f, 0.5f)); // keep grey: a red tint turns this sky GREEN
sky.SetColor("_GroundColor", new Color(0.22f, 0.18f, 0.22f));
sky.SetFloat("_Exposure", 1.25f);
RenderSettings.skybox = sky;
RenderSettings.sun = sun;
RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Skybox;
RenderSettings.ambientIntensity = 1f;

RenderSettings.fog = true;                                    // haze hides the edge of a big sea or ground
RenderSettings.fogMode = FogMode.ExponentialSquared;
RenderSettings.fogDensity = 0.012f;                           // 0.005 clear, 0.02 hazy, 0.05 thick
RenderSettings.fogColor = new Color(0.93f, 0.6f, 0.45f);      // match the horizon colour
DynamicGI.UpdateEnvironment();                                // re-bake ambient from the new sky
foreach (var c in Object.FindObjectsByType<Camera>(FindObjectsInactive.Exclude)) c.clearFlags = CameraClearFlags.Skybox;
EditorUtility.SetDirty(sky);
print("sunset sky set; sun at " + sunGo.transform.eulerAngles);
```
The sunset colour comes from the low sun plus a thick atmosphere, not from _SkyTint: the tint works
inversely (MEASURED on 6000.7.1f1: tint (1, 0.62, 0.45) rendered a green sky). Leave it grey (0.5).
For a clear day use rotation X 55, colour #FFF4E5, _AtmosphereThickness 1, fog density 0.004 and a pale
blue fog colour. For night: _Exposure 0.15, moonlight from the table, fog colour dark blue.

## A sea or open ground must reach the horizon
A Plane is 10 m per unit of scale. A 100-200 m sea leaves its edge and a dark band under the sky in every
wide shot. Scale it to 200 (2 km) and give cameras farClipPlane 1500; the fog above blends it into the
horizon. (MEASURED 6000.7.1f1: scale 15 showed the corner, scale 200 did not; the Unreal panel found the
same with a 1-2 km plane.)

## Key, fill and rim
The sun is the warm key light. A dark side facing the camera reads as a hole: add a cool fill, a second
directional light from the opposite side, colour #9FB8FF, intensity 0.25 to 0.4, shadows off. For a
subject that melts into the background add a rim light: a directional light from behind the subject
(facing the camera), intensity 0.4 to 0.7, shadows off.

## Extra lights
- Lamps, windows, screens: give the object a glow (create_object or modify_object "emission": "#FFCC66")
  and, if it should light its surroundings, add a point light just outside its mesh, not inside it
  (a light inside a closed cube lights only the cube's inside).
- Point light: range 4 to 15 m, intensity 1 to 3. Spot light: spotAngle 30 to 60.
- More than about 8 point lights near each other is slow in Built-in forward rendering; fake the rest with glow.

## Check
look after lighting. All one dark colour: the sun points up (X below 0) or the camera is inside something.
Too dark overall: fix the sun (angle, intensity), don't push ambient intensity past about 1.5.
Washed-out white: intensity above 2 or _Exposure above 2. Set the sky in one place only (RenderSettings),
not also a Skybox component on the camera.
Tested on Built-in (6000.7.1f1). "Skybox/Procedural" also exists in URP; URP's new-project light falloff
is inverse-square, so point lights there need higher intensity. Ideas on precedence and dark scenes from
Unity's light-scene skill (Unity Companion License: ideas only, rewritten).
