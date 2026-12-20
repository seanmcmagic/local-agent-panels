# level-blockout: hills with Terrain, stairs, ramps and arches with ProBuilder, instead of flat planes

## Which one
- Open ground, hills, valleys, a beach: a Terrain (built into Unity, no package). One Terrain per level.
- Walkable shapes a player climbs: stairs, ramps, arches, doorways, platforms: ProBuilder shapes (package
  com.unity.probuilder; check with the first block below). Without ProBuilder use scaled cubes, and a cube
  rotated 20 degrees for a ramp.
- Keep slopes a player walks up under 40 degrees (CharacterController slopeLimit is 45) and steps under
  0.3 m (stepOffset). Put the player's start on flat ground.

## Hills with a Terrain
```csharp
// 100 x 100 m of rolling hills up to 12 m, flat in the middle (25 m across) for the build, two layers
// painted by slope: grass on flat ground, rock on steep ground. The data is saved as an asset.
if (!AssetDatabase.IsValidFolder("Assets/Terrain")) AssetDatabase.CreateFolder("Assets", "Terrain");
var td = new TerrainData { heightmapResolution = 129, alphamapResolution = 128 };
td.size = new Vector3(100, 12, 100);
int n = td.heightmapResolution;
var h = new float[n, n];
for (int y = 0; y < n; y++)
    for (int x = 0; x < n; x++)
    {
        float u = x / (float)(n - 1), v = y / (float)(n - 1);
        float hill = Mathf.PerlinNoise(u * 4f + 3.1f, v * 4f + 7.7f) * 0.7f + Mathf.PerlinNoise(u * 11f, v * 11f) * 0.12f;
        float d = Vector2.Distance(new Vector2(u, v), new Vector2(0.5f, 0.5f)) * 100f;   // metres from the middle
        h[y, x] = hill * Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(12f, 30f, d));      // flat inside 12 m, full hills past 30 m
    }
td.SetHeights(0, 0, h);
TerrainLayer Layer(string name, Color c)
{
    var tex = new Texture2D(4, 4); var px = new Color[16]; for (int i = 0; i < 16; i++) px[i] = c; tex.SetPixels(px); tex.Apply();
    AssetDatabase.CreateAsset(tex, $"Assets/Terrain/{name}.asset");
    var l = new TerrainLayer { diffuseTexture = tex, tileSize = new Vector2(4, 4) };
    AssetDatabase.CreateAsset(l, $"Assets/Terrain/{name}Layer.terrainlayer");
    return l;
}
td.terrainLayers = new[] { Layer("Grass", new Color(0.36f, 0.5f, 0.24f)), Layer("Rock", new Color(0.45f, 0.42f, 0.38f)) };
var a = new float[td.alphamapResolution, td.alphamapResolution, 2];
for (int y = 0; y < td.alphamapResolution; y++)
    for (int x = 0; x < td.alphamapResolution; x++)
    {
        float steep = td.GetSteepness((x + 0.5f) / td.alphamapResolution, (y + 0.5f) / td.alphamapResolution);
        float rock = Mathf.InverseLerp(22f, 35f, steep);
        a[y, x, 0] = 1f - rock; a[y, x, 1] = rock;
    }
td.SetAlphamaps(0, 0, a);
AssetDatabase.CreateAsset(td, "Assets/Terrain/Hills.asset");
var go = Terrain.CreateTerrainGameObject(td);
go.name = "Hills";
go.transform.position = new Vector3(-50, 0, -50);   // the flat middle is at the world origin
print("terrain: 100 x 100 m, hills up to 12 m, flat 25 m middle at (0, 0, 0)");
```
- Height at a point (to stand things on the ground): `Terrain.activeTerrain.SampleHeight(pos) + terrain.transform.position.y`.
- Taller mountains: raise td.size.y; gentler: lower the 4f noise scale. Water: a big plane at the valley height.

## ProBuilder installed?
```csharp
print(System.Type.GetType("UnityEngine.ProBuilder.ProBuilderMesh, Unity.ProBuilder") != null ? "ProBuilder: yes" : "ProBuilder: no (use cubes)");
```

## Stairs, a ramp, an arch and a doorway (ProBuilder)
```csharp-probuilder
using UnityEngine.ProBuilder;
// Each shape is an editable ProBuilder mesh with a MeshCollider, so the player can walk on it.
GameObject Place(ProBuilderMesh m, string name, Vector3 pos, float yaw, Color c)
{
    m.gameObject.name = name;
    m.transform.SetPositionAndRotation(pos, Quaternion.Euler(0, yaw, 0));
    var mat = new Material(UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline?.defaultMaterial ?? new Material(Shader.Find("Standard")));
    mat.color = c; if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", c);
    m.GetComponent<MeshRenderer>().sharedMaterial = mat;
    m.gameObject.AddComponent<MeshCollider>();
    return m.gameObject;
}
var stone = new Color(0.62f, 0.6f, 0.56f);
// Stairs: 2 m wide, 1.5 m up, 3 m deep, 8 steps (0.19 m each, under the 0.3 m stepOffset).
Place(ShapeGenerator.GenerateStair(PivotLocation.FirstVertex, new Vector3(2, 1.5f, 3), 8, true), "Stairs", new Vector3(4, 0, 0), 0, stone);
// Ramp: a prism 3 m wide, 1.5 m high, 5 m long (about 17 degrees).
Place(ShapeGenerator.GeneratePrism(PivotLocation.FirstVertex, new Vector3(3, 1.5f, 5)), "Ramp", new Vector3(-7, 0, 0), 0, stone);
// Arch: half circle, 3 m radius, 1 m thick, 1 m deep.
Place(ShapeGenerator.GenerateArch(PivotLocation.FirstVertex, 180, 3, 1, 1, 9, true, true, true, true, true), "Arch", new Vector3(0, 0, 6), 0, stone);
// Doorway: a wall 4 m wide, 3 m high with a 2 m x 2.2 m opening.
Place(ShapeGenerator.GenerateDoor(PivotLocation.FirstVertex, 4, 3, 0.8f, 1, 0.3f), "Doorway", new Vector3(0, 0, -6), 0, stone);
print("ProBuilder: stairs, ramp, arch and doorway with colliders");
```
PivotLocation.FirstVertex puts the shape's corner at its position, on the ground. Edit a shape later with
ProBuilder's tools, or replace it: these are blockout pieces, swapped for art later.

## Check
look view "scene" from above and the side: stairs and ramps meet the ground with no gap or step at the
bottom, and the top lands on the platform it leads to. Then play the level (guide player-controls).
Tested on 6000.7.1f1: Terrain (Built-in and URP), ProBuilder 6.1.4.
