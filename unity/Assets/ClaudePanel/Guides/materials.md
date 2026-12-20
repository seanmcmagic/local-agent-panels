# materials: colours, glow, metal, glass and water that render right in Built-in or URP

## First: which render pipeline?
get_scene prints "Render pipeline: Built-in" or the URP/HDRP asset name. The shader and its property
names depend on it (idea from CoplayDev unity-mcp's tools reference, MIT):
| | Built-in | URP |
|---|---|---|
| Shader | "Standard" | "Universal Render Pipeline/Lit" |
| Colour | _Color | _BaseColor |
| Texture | _MainTex | _BaseMap |
| Shininess | _Glossiness | _Smoothness |
| Metal | _Metallic | _Metallic |
| Glow | _EmissionColor + keyword _EMISSION | same |
A magenta object means its shader does not exist in this pipeline: fix the shader, do not touch the lights
(idea from Unity's light-scene skill, rewritten).
material.color writes whichever colour property the shader marks as main, so it works in both.

## Edit mode rules
- Use renderer.sharedMaterial, never renderer.material (that leaks a copy per call in edit mode).
- create_object/modify_object "color" already gives each object its own material; "emission" adds glow.
- For a look used on many objects (all rocks, all planks), make ONE material asset and share it: fewer
  materials = fewer draw calls, and changing it later changes all of them.

```csharp
// One shared material per look, saved as an asset; works in Built-in and URP.
bool urp = UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline != null;
Shader lit = Shader.Find(urp ? "Universal Render Pipeline/Lit" : "Standard");
Material Make(string name, Color c, float smooth, float metal) {
    if (!AssetDatabase.IsValidFolder("Assets/Materials")) AssetDatabase.CreateFolder("Assets", "Materials");
    var path = "Assets/Materials/" + name + ".mat";
    var m = AssetDatabase.LoadAssetAtPath<Material>(path);
    if (m == null) { m = new Material(lit); AssetDatabase.CreateAsset(m, path); }
    m.color = c;
    m.SetFloat(urp ? "_Smoothness" : "_Glossiness", smooth);
    m.SetFloat("_Metallic", metal);
    m.enableInstancing = true;            // many copies of one mesh + this material draw together
    EditorUtility.SetDirty(m);
    return m;
}
var rock = Make("Rock", new Color(0.42f, 0.40f, 0.38f), 0.15f, 0f);
var brass = Make("Brass", new Color(0.78f, 0.6f, 0.25f), 0.7f, 1f);
for (int i = 0; i < 3; i++) {
    var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
    go.name = "Rock" + (i + 1);
    go.transform.position = new Vector3(i * 2f, 0.3f, 0f);
    go.transform.localScale = new Vector3(1.2f, 0.6f, 0.9f);
    go.GetComponent<Renderer>().sharedMaterial = rock;
}
print("shared materials: " + AssetDatabase.GetAssetPath(rock) + ", " + AssetDatabase.GetAssetPath(brass));
```

## Values that look like the real thing (Built-in _Glossiness = URP _Smoothness)
| Surface | Colour | Smoothness | Metallic |
|---|---|---|---|
| Sand | #D8C08A | 0.1 | 0 |
| Grass | #5E8C3A | 0.1 | 0 |
| Rock | #6B6660 | 0.15 | 0 |
| Wood planks | #7A5230 | 0.25 | 0 |
| Painted plaster | #E8E2D6 | 0.2 | 0 |
| Brick | #8E4A36 | 0.1 | 0 |
| Steel | #B8BCC2 | 0.75 | 1 |
| Gold / brass | #C99A40 | 0.7 | 1 |
| Plastic | any bright colour | 0.5 | 0 |
| Water (deep) | #1E4D6B | 0.92 | 0 |
Pure black, pure white and fully saturated colours look fake under a sun: stay between about 5% and 90%.
Water is mostly the sky's reflection, so it needs high smoothness and a sky (guide lighting-and-sky).

## Glass and other see-through things
Transparency needs the material switched to a transparent mode. Built-in Standard:

```csharp-builtin
var glass = new Material(Shader.Find("Standard")) { name = "Glass" };
glass.color = new Color(0.75f, 0.9f, 1f, 0.25f);     // alpha = how see-through
glass.SetFloat("_Mode", 3f);                          // 3 = Transparent
glass.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.One);
glass.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
glass.SetInt("_ZWrite", 0);
glass.DisableKeyword("_ALPHATEST_ON"); glass.DisableKeyword("_ALPHABLEND_ON"); glass.EnableKeyword("_ALPHAPREMULTIPLY_ON");
glass.SetFloat("_Glossiness", 0.95f);
glass.renderQueue = 3000;
var pane = GameObject.CreatePrimitive(PrimitiveType.Cube);
pane.name = "WindowGlass"; pane.transform.localScale = new Vector3(1f, 1f, 0.03f);
pane.GetComponent<Renderer>().sharedMaterial = glass;
print("glass pane ready");
```
URP Lit:

```csharp-urp
var glass = new Material(Shader.Find("Universal Render Pipeline/Lit")) { name = "Glass" };
glass.SetFloat("_Surface", 1f);                       // 1 = Transparent
glass.SetFloat("_Blend", 0f);                         // alpha blend
glass.SetOverrideTag("RenderType", "Transparent");
glass.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.SrcAlpha);
glass.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
glass.SetInt("_ZWrite", 0);
glass.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
glass.SetColor("_BaseColor", new Color(0.75f, 0.9f, 1f, 0.25f));
glass.SetFloat("_Smoothness", 0.95f);
glass.renderQueue = 3000;
var pane = GameObject.CreatePrimitive(PrimitiveType.Cube);
pane.name = "WindowGlass"; pane.transform.localScale = new Vector3(1f, 1f, 0.03f);
pane.GetComponent<Renderer>().sharedMaterial = glass;
print("URP glass pane ready");
```

## Glow
Lamps, windows at night, screens, lava: "emission": "#FFCC66" on create_object or modify_object.
Glow does not light other objects; add a point light beside it for that (guide lighting-and-sky).
