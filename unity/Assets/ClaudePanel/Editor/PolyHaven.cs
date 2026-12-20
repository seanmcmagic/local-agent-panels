// PolyHaven.cs — the assets tool: free CC0 skies (HDRIs) and ground/wall textures from Poly Haven.
//
// Written from scratch against Poly Haven's public HTTP API (https://api.polyhaven.com); no Poly Haven code is used.
// Same approach as the Blender panel's assets tool: every request carries this panel's own User-Agent (their API
// terms ask apps to identify themselves), the asset list is cached for 12 hours, and every asset brought in adds a
// credit line to Assets/PolyHaven/CREDITS.txt and names Poly Haven in the chat.
// Threads: search and download run on the agent thread (network and disk only); import and apply use Unity's API
// and run on the main thread.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

namespace ClaudePanel
{
    public static class PolyHaven
    {
        const string Api = "https://api.polyhaven.com";
        const string UA = "unity-local-mcp-panel/0.2";
        const string Root = "Assets/PolyHaven";
        static readonly HttpClient Http = MakeClient();

        static HttpClient MakeClient()
        {
            var c = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
            c.DefaultRequestHeaders.UserAgent.ParseAdd(UA);
            return c;
        }

        static string CacheDir()
        {
            var d = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "Library", "ClaudePanel");
            Directory.CreateDirectory(d);
            return d;
        }

        static string Offline(Exception e) =>
            "Poly Haven can't be reached (no internet, or the site is down): " + e.Message +
            ". Assets already in Assets/PolyHaven still work; build the rest with the procedural sky and colours.";

        static byte[] Get(string url) => Http.GetByteArrayAsync(url).GetAwaiter().GetResult();

        static Dictionary<string, object> Index()
        {
            var path = Path.Combine(CacheDir(), "polyhaven_assets.json");
            if (File.Exists(path) && (DateTime.Now - File.GetLastWriteTime(path)).TotalHours < 12)
                return Json.Parse(File.ReadAllText(path)) as Dictionary<string, object>;
            try
            {
                var bytes = Get(Api + "/assets?type=all");
                File.WriteAllBytes(path, bytes);
                return Json.Parse(System.Text.Encoding.UTF8.GetString(bytes)) as Dictionary<string, object>;
            }
            catch when (File.Exists(path)) { return Json.Parse(File.ReadAllText(path)) as Dictionary<string, object>; }   // offline: old list
        }

        static string Flat(object o)
        {
            switch (o)
            {
                case string s: return s;
                case List<object> l: return string.Join(" ", l.Select(Flat));
                case Dictionary<string, object> d: return string.Join(" ", d.Values.Select(Flat));
                default: return o?.ToString() ?? "";
            }
        }

        /// <summary>Agent thread: the assets tool.</summary>
        public static LocalTools.Result Tool(Dictionary<string, object> a, Func<Func<LocalTools.Result>, LocalTools.Result> onMain)
        {
            var action = (Json.GetStr(a, "action", "search") ?? "search").ToLowerInvariant();
            try
            {
                return action == "get" ? GetAsset(a, onMain) : Search(Json.GetStr(a, "query", ""), Json.GetStr(a, "kind", "any"));
            }
            catch (HttpRequestException e) { return Fail(Offline(e), "Poly Haven: offline"); }
            catch (System.Threading.Tasks.TaskCanceledException e) { return Fail(Offline(e), "Poly Haven: offline"); }
            catch (Exception e) { return Fail("Poly Haven: " + e.Message, "Poly Haven: failed"); }
        }

        static LocalTools.Result Fail(string t, string s) => new LocalTools.Result { Ok = false, Text = t, Summary = s };

        static LocalTools.Result Search(string query, string kind)
        {
            var words = Regex.Matches((query ?? "").ToLowerInvariant(), "[a-z0-9]+").Cast<Match>().Select(m => m.Value)
                .Where(w => w != "a" && w != "an" && w != "the" && w != "of" && w != "sky" && w != "texture").ToList();
            int want = kind == "hdri" ? 0 : kind == "texture" ? 1 : -1;
            var idx = Index();
            var hits = new List<(double score, string line)>();
            foreach (var kv in idx)
            {
                if (!(kv.Value is Dictionary<string, object> info)) continue;
                var type = Json.GetInt(info, "type", -1);
                if (type == 2 || (want >= 0 && type != want)) continue;   // models: scanned, often millions of polygons
                var name = (kv.Key.Replace('_', ' ') + " " + Json.GetStr(info, "name", "")).ToLowerInvariant();
                var rest = (Flat(info.TryGetValue("tags", out var t) ? t : null) + " " + Flat(info.TryGetValue("category", out var c) ? c : null) + " " +
                            Flat(info.TryGetValue("categories", out var cs) ? cs : null) + " " + Flat(info.TryGetValue("attributes", out var at) ? at : null)).ToLowerInvariant();
                double score = 0; bool all = true;
                foreach (var w in words)
                {
                    var rx = new Regex(@"\b" + Regex.Escape(w.Length > 3 && w.EndsWith("s") ? w.Substring(0, w.Length - 1) : w) + @"(s|es)?\b");
                    if (rx.IsMatch(name)) score += 3; else if (rx.IsMatch(rest)) score += 2; else all = false;
                }
                if (score > 0 && all) score += 3;   // every word matched beats one strong match
                if (score <= 0) continue;
                // A game sky should be sky only: "puresky" HDRIs have no ground, buildings or people in them.
                if (type == 0 && (kv.Key.Contains("puresky") || rest.Contains("pure skies"))) score += 1.5;
                score += Math.Min(Json.GetInt(info, "download_count", 0), 2000000) / 4e6;
                var tod = type == 0 && info.TryGetValue("attributes", out var atr) && atr is Dictionary<string, object> ad2 ? Json.GetStr(ad2, "time_of_day", "") : "";
                hits.Add((score, $"{kv.Key} ({(type == 0 ? "hdri sky" + (tod.Length > 0 ? ", " + tod : "") : "texture")}): {Json.GetStr(info, "name", kv.Key)}"));
            }
            var top = hits.OrderByDescending(h => h.score).Take(8).Select(h => h.line).ToList();
            return new LocalTools.Result
            {
                Ok = true, Summary = $"Poly Haven: searched '{ClaudeBridge.Trim(query, 40)}'",
                Text = top.Count == 0
                    ? "Nothing on Poly Haven matches '" + query + "'. Try other words (e.g. sunset, overcast, night, forest, sand, grass, brick, cobblestone)."
                    : "Poly Haven (free, CC0). Bring one in with action get, id <id> (a sky sets the scene's sky and light; a texture needs apply_to):\n- " + string.Join("\n- ", top),
            };
        }

        static string Url(Dictionary<string, object> files, string map, string fmt)
        {
            if (!(files.TryGetValue(map, out var m) && m is Dictionary<string, object> md)) return null;
            if (!(md.TryGetValue("1k", out var r) && r is Dictionary<string, object> rd)) return null;
            return rd.TryGetValue(fmt, out var f) && f is Dictionary<string, object> fd ? Json.GetStr(fd, "url", null) : null;
        }

        static LocalTools.Result GetAsset(Dictionary<string, object> a, Func<Func<LocalTools.Result>, LocalTools.Result> onMain)
        {
            var id = (Json.GetStr(a, "id", "") ?? "").Trim();
            if (!Regex.IsMatch(id, "^[a-z0-9_]+$")) return Fail("Give the id from a search (letters, digits and _), e.g. kloofendal_48d_partly_cloudy_puresky.", "Poly Haven: bad id");
            var idx = Index();
            if (!(idx.TryGetValue(id, out var io) && io is Dictionary<string, object> info)) return Fail($"Poly Haven has no '{id}'. Search first.", "Poly Haven: not found");
            var type = Json.GetInt(info, "type", -1);
            var files = Json.Parse(System.Text.Encoding.UTF8.GetString(Get(Api + "/files/" + id))) as Dictionary<string, object>;
            var name = Json.GetStr(info, "name", id);
            var authors = info.TryGetValue("authors", out var au) && au is Dictionary<string, object> ad ? string.Join(", ", ad.Keys) : "Poly Haven";
            if (type == 0)
            {
                var url = Url(files, "hdri", "hdr") ?? throw new Exception("no 1k HDR file for " + id);
                var rel = $"{Root}/Skies/{id}_1k.hdr";
                Save(rel, url);
                return onMain(() => ApplySky(rel, id, name, authors));
            }
            if (type == 1)
            {
                var target = Json.GetStr(a, "apply_to", "");
                if (string.IsNullOrEmpty(target)) return Fail("A texture needs apply_to: the object to cover (e.g. \"Ground\").", "Poly Haven: apply_to missing");
                var diff = Url(files, "Diffuse", "jpg") ?? throw new Exception("no colour map for " + id);
                var nor = Url(files, "nor_gl", "jpg");
                var dir = $"{Root}/Textures/{id}";
                Save($"{dir}/{id}_diff_1k.jpg", diff);
                if (nor != null) Save($"{dir}/{id}_nor_gl_1k.jpg", nor);
                var tiling = (float)(a.TryGetValue("tiling", out var tl) && tl != null && double.TryParse(tl.ToString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var tv) ? tv : 0);
                return onMain(() => ApplyTexture(dir, id, name, authors, nor != null, target, tiling));
            }
            return Fail("Models are not supported here (Poly Haven scans are often millions of polygons); use primitives or ProBuilder.", "Poly Haven: model refused");
        }

        static void Save(string rel, string url)
        {
            var full = Path.Combine(Directory.GetParent(Application.dataPath).FullName, rel);
            if (File.Exists(full) && new FileInfo(full).Length > 0) return;   // cached
            Directory.CreateDirectory(Path.GetDirectoryName(full));
            var bytes = Get(url);
            if (bytes.Length > 60 * 1024 * 1024) throw new Exception("file over 60 MB");
            File.WriteAllBytes(full + ".part", bytes);
            if (File.Exists(full)) File.Delete(full);
            File.Move(full + ".part", full);
        }

        static void Credit(string id, string name, string authors)
        {
            var path = Path.Combine(Directory.GetParent(Application.dataPath).FullName, Root, "CREDITS.txt");
            var line = $"{name} ({id}) by {authors}, Poly Haven, CC0: https://polyhaven.com/a/{id}";
            var old = File.Exists(path) ? File.ReadAllText(path) : "Assets from Poly Haven (https://polyhaven.com), CC0 1.0. Credit is not required but kind.\n";
            if (!old.Contains(line)) File.WriteAllText(path, old + line + "\n");
        }

        static LocalTools.Result ApplySky(string rel, string id, string name, string authors)
        {
            AssetDatabase.ImportAsset(rel, ImportAssetOptions.ForceSynchronousImport);
            var tex = AssetDatabase.LoadAssetAtPath<Texture>(rel);
            if (tex == null) return Fail("Unity could not import " + rel, "Poly Haven: import failed");
            var matPath = $"{Root}/Skies/{id}.mat";
            var mat = AssetDatabase.LoadAssetAtPath<Material>(matPath);
            if (mat == null) { mat = new Material(Shader.Find("Skybox/Panoramic")); AssetDatabase.CreateAsset(mat, matPath); }
            mat.SetTexture("_MainTex", tex);
            mat.SetFloat("_Exposure", 1f);
            RenderSettings.skybox = mat;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Skybox;
            DynamicGI.UpdateEnvironment();
            foreach (var c in Object.FindObjectsByType<Camera>(FindObjectsInactive.Exclude)) c.clearFlags = CameraClearFlags.Skybox;
            EditorUtility.SetDirty(mat);
            Credit(id, name, authors);
            UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(UnityEngine.SceneManagement.SceneManager.GetActiveScene());
            return new LocalTools.Result
            {
                Ok = true, Summary = $"Poly Haven: {name} sky (CC0)",
                Text = $"Sky set to Poly Haven '{name}' (CC0, by {authors}); ambient light now comes from it. Turn the sun " +
                       "(directional light) to match where the sky is brightest, and set Skybox _Rotation (0-360) on " + matPath +
                       " to turn the sky. Credit added to Assets/PolyHaven/CREDITS.txt.",
            };
        }

        static LocalTools.Result ApplyTexture(string dir, string id, string name, string authors, bool hasNormal, string target, float tiling)
        {
            var go = GameObject.Find(target);
            var r = go != null ? go.GetComponent<Renderer>() : null;
            if (r == null) return Fail($"No object '{target}' with a renderer to put the texture on.", "Poly Haven: no target");
            var diffPath = $"{dir}/{id}_diff_1k.jpg";
            AssetDatabase.ImportAsset(diffPath, ImportAssetOptions.ForceSynchronousImport);
            Texture2D nor = null;
            if (hasNormal)
            {
                var np = $"{dir}/{id}_nor_gl_1k.jpg";
                AssetDatabase.ImportAsset(np, ImportAssetOptions.ForceSynchronousImport);
                if (AssetImporter.GetAtPath(np) is TextureImporter ti && ti.textureType != TextureImporterType.NormalMap)
                { ti.textureType = TextureImporterType.NormalMap; ti.SaveAndReimport(); }
                nor = AssetDatabase.LoadAssetAtPath<Texture2D>(np);
            }
            var diff = AssetDatabase.LoadAssetAtPath<Texture2D>(diffPath);
            var matPath = $"{dir}/{id}.mat";
            var mat = AssetDatabase.LoadAssetAtPath<Material>(matPath);
            if (mat == null)
            {
                var basis = UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline?.defaultMaterial;
                mat = basis != null ? new Material(basis) : new Material(Shader.Find("Standard"));
                AssetDatabase.CreateAsset(mat, matPath);
            }
            bool urp = mat.HasProperty("_BaseMap");
            mat.SetTexture(urp ? "_BaseMap" : "_MainTex", diff);
            mat.color = Color.white; if (urp) mat.SetColor("_BaseColor", Color.white);
            if (nor != null) { mat.SetTexture("_BumpMap", nor); mat.EnableKeyword("_NORMALMAP"); }
            if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", 0.2f);
            if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.2f);
            // Tiling: about one repeat per 2 m of the object's largest side unless asked (Poly Haven textures are ~2 m).
            var size = r.bounds.size; var span = Mathf.Max(size.x, size.z, 0.5f);
            var t = tiling > 0 ? tiling : Mathf.Max(1f, Mathf.Round(span / 2f));
            mat.mainTextureScale = new Vector2(t, t);
            if (urp) mat.SetTextureScale("_BaseMap", new Vector2(t, t));
            r.sharedMaterial = mat;
            EditorUtility.SetDirty(mat);
            Credit(id, name, authors);
            UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(go.scene);
            return new LocalTools.Result
            {
                Ok = true, Summary = $"Poly Haven: {name} on {target} (CC0)",
                Text = $"Put Poly Haven '{name}' (CC0, by {authors}) on '{target}', tiled {t}x{t}" + (nor != null ? " with its normal map" : "") +
                       $". Material: {matPath}. Change tiling with action get again and tiling <n>. Credit added to Assets/PolyHaven/CREDITS.txt.",
            };
        }
    }
}
