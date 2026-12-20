# many-copies: group parts under an empty, turn one into a prefab, place copies, keep it fast

## Build a thing from parts: parent them to an EMPTY, never to a stretched part
A child takes on its parent's scale. Leaves under a trunk scaled (0.2, 1, 0.2) come out as thin slivers,
and a light under a cube scaled 0.8 lands somewhere else. So:
1. create_object kind "empty" named after the whole thing ("Palm1") at its ground position, scale 1.
2. Create every part with parent "Palm1"; positions are then relative to the palm's foot.
3. Move, turn or copy the whole thing by its empty.

## Many copies of one thing: make a prefab, then place instances
Three palms, a row of fence posts or a street of houses should be one prefab placed many times,
not the same ten parts typed again. Change the prefab once, every copy follows.

```csharp
// Build one palm from parts under an empty, save it as a prefab, place three instances.
// Materials a prefab uses must be saved assets, or the copies come out with no material.
if (!AssetDatabase.IsValidFolder("Assets/Materials")) AssetDatabase.CreateFolder("Assets", "Materials");
Material Mat(string n, Color c) {
    var path = "Assets/Materials/" + n + ".mat";
    var m = AssetDatabase.LoadAssetAtPath<Material>(path);
    if (m == null) {
        m = new Material(Shader.Find(UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline != null ? "Universal Render Pipeline/Lit" : "Standard"));
        AssetDatabase.CreateAsset(m, path);
    }
    m.color = c; m.enableInstancing = true; EditorUtility.SetDirty(m);
    return m;
}
var bark = Mat("Bark", new Color(0.45f, 0.33f, 0.2f));
var leaf = Mat("PalmLeaf", new Color(0.2f, 0.45f, 0.15f));
var root = new GameObject("Palm");
GameObject Part(PrimitiveType t, string n, Vector3 pos, Vector3 rot, Vector3 scale, Material m) {
    var g = GameObject.CreatePrimitive(t);
    g.name = n; g.transform.SetParent(root.transform, false);
    g.transform.localPosition = pos; g.transform.localEulerAngles = rot; g.transform.localScale = scale;
    g.GetComponent<Renderer>().sharedMaterial = m;
    Object.DestroyImmediate(g.GetComponent<Collider>());   // decoration needs no collider
    return g;
}
for (int i = 0; i < 3; i++)                                 // trunk: three segments, each leaning a bit more
    Part(PrimitiveType.Cylinder, "Trunk" + i, new Vector3(i * 0.12f, 0.6f + i * 1.15f, 0), new Vector3(0, 0, -4 - i * 4), new Vector3(0.28f - i * 0.04f, 0.6f, 0.28f - i * 0.04f), bark);
for (int i = 0; i < 6; i++) {                               // leaves: flattened spheres fanned around the top
    float a = i * 60f;
    var dir = Quaternion.Euler(0, a, 0) * Vector3.forward;
    Part(PrimitiveType.Sphere, "Leaf" + i, new Vector3(0.36f, 3.5f, 0) + dir * 0.9f, new Vector3(20, a, 0), new Vector3(0.5f, 0.08f, 1.9f), leaf);
}
if (!AssetDatabase.IsValidFolder("Assets/Prefabs")) AssetDatabase.CreateFolder("Assets", "Prefabs");
var prefab = PrefabUtility.SaveAsPrefabAsset(root, "Assets/Prefabs/Palm.prefab");
Object.DestroyImmediate(root);
var spots = new[] { new Vector3(2, 0, -3), new Vector3(-3, 0, -4), new Vector3(4, 0, 3) };
for (int i = 0; i < spots.Length; i++) {
    var p = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
    p.name = "Palm" + (i + 1);
    p.transform.position = spots[i];
    p.transform.rotation = Quaternion.Euler(0, i * 137f, 0);       // vary the turn so copies don't look stamped
    p.transform.localScale = Vector3.one * (0.9f + 0.1f * i);
    Undo.RegisterCreatedObjectUndo(p, "place palm");
}
var r0 = GameObject.Find("Palm1").GetComponentInChildren<Renderer>();
print("prefab " + AssetDatabase.GetAssetPath(prefab) + ", 3 instances placed, material " + (r0.sharedMaterial ? r0.sharedMaterial.name : "MISSING"));
```
Unity 6.7 warns about old-format prefab data only; SaveAsPrefabAsset / InstantiatePrefab are unchanged.

## Keep it fast when there are hundreds
- Share one material across all copies and set material.enableInstancing = true (one draw for many).
- Things that never move (rocks, buildings, fences): mark them static so Unity batches them.
  GameObjectUtility.SetStaticEditorFlags(go, StaticEditorFlags.BatchingStatic);
- Scatter with a fixed seed (new System.Random(42)) so a rebuild puts things in the same places.
- Copies need room: check spacing against each object's size (renderer.bounds) so they don't overlap.

## Check
get_scene should show Palm1..Palm3 each with its parts underneath, not 30 loose objects at the root.
