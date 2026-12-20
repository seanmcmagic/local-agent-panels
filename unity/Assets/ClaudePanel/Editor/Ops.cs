// Ops.cs — what the agent can actually do to this editor.
//
// Every op runs on the main thread (called from EditorApplication.update) and
// returns TEXT, because the consumer is a language model, not a program. Where
// a number matters it is stated exactly; nothing is summarised away.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.Compilation;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ClaudePanel
{
    public static class Ops
    {
        public static string Execute(string op, Dictionary<string, object> a)
        {
            switch (op)
            {
                case "scene_info": return SceneInfo(Math.Min(Json.GetInt(a, "depth", 2), 6));
                case "console": return ClaudeBridge.ReadConsole(
                    Json.GetStr(a, "level", "all"), Json.GetInt(a, "limit", 40), Json.GetBool(a, "clear"));
                case "refresh": return Refresh();
                case "import_asset": return Import(a);
                case "screenshot": return Screenshot(Json.GetStr(a, "view", "scene"), Json.GetInt(a, "width", 1280));
                case "menu": return Menu(Json.GetStr(a, "item", ""));
                case "play": return Play(Json.GetStr(a, "state", "play"));
                default: throw new Exception($"unknown unity op '{op}'");
            }
        }

        // ---------------------------------------------------------- scene info

        internal static string SceneInfo(int depth)
        {
            var sb = new StringBuilder();
            var scene = SceneManager.GetActiveScene();
            sb.AppendLine($"Scene: {scene.name}  ({(string.IsNullOrEmpty(scene.path) ? "unsaved" : scene.path)})");
            sb.AppendLine($"Dirty (unsaved changes): {scene.isDirty}");
            sb.AppendLine($"Play mode: {(EditorApplication.isPlaying ? "PLAYING" : "stopped")}" +
                          (EditorApplication.isPaused ? " (paused)" : ""));
            sb.AppendLine($"Render pipeline: {(GraphicsSettingsPipeline() ?? "Built-in")}");
            sb.AppendLine($"Unity {Application.unityVersion}");

            var roots = scene.GetRootGameObjects();
            var total = UnityEngine.Object.FindObjectsByType<Transform>(
                FindObjectsInactive.Include).Length;
            sb.AppendLine($"\n{roots.Length} root object(s), {total} transforms total. Hierarchy to depth {depth}:");
            foreach (var r in roots) Walk(r.transform, 0, depth, sb);

            var sel = Selection.gameObjects;
            sb.AppendLine($"\nSelection: {(sel.Length == 0 ? "(nothing selected)" : string.Join(", ", sel.Select(g => g.name)))}");
            sb.AppendLine($"Console right now: {ClaudeBridge.ErrorCount} error(s), {ClaudeBridge.WarningCount} warning(s)");
            return sb.ToString();
        }

        static string GraphicsSettingsPipeline()
        {
            var rp = UnityEngine.Rendering.GraphicsSettings.defaultRenderPipeline;
            return rp == null ? null : rp.GetType().Name;
        }

        static void Walk(Transform t, int d, int max, StringBuilder sb)
        {
            var pad = new string(' ', 2 + d * 2);
            var comps = t.GetComponents<Component>()
                .Where(c => c != null && !(c is Transform))
                .Select(c => c.GetType().Name);
            var cs = comps.Any() ? "  [" + string.Join(", ", comps.Take(6)) + "]" : "";
            var off = t.gameObject.activeSelf ? "" : "  (inactive)";
            sb.AppendLine($"{pad}{t.name}{cs}{off}");
            if (d >= max)
            {
                if (t.childCount > 0) sb.AppendLine($"{pad}  … {t.childCount} more child(ren)");
                return;
            }
            for (int i = 0; i < t.childCount; i++) Walk(t.GetChild(i), d + 1, max, sb);
        }

        // ------------------------------------------------------------- refresh

        static string Refresh()
        {
            // Recompiling reloads the app domain, which wipes this static state
            // and would strand the reply. So: state the intent, hand back
            // immediately, and let the poller resume after the reload.
            var before = ClaudeBridge.ErrorCount;
            AssetDatabase.Refresh(ImportAssetOptions.Default);
            CompilationPipeline.RequestScriptCompilation();
            return
                "AssetDatabase.Refresh() + script compilation requested.\n" +
                $"Errors before this call: {before}.\n" +
                "Unity now recompiles and RELOADS THE APP DOMAIN, so this reply cannot include the result. " +
                "Wait a moment and call unity_console (level:\"error\") to read compile errors — they are " +
                "captured across the reload. Do not claim a script compiled until you have.";
        }

        // -------------------------------------------------------------- import

        static string Import(Dictionary<string, object> a)
        {
            var src = Json.GetStr(a, "path", "");
            if (string.IsNullOrEmpty(src) || !File.Exists(src))
                throw new Exception($"source file not found: {src}");

            var into = Json.GetStr(a, "into", "Assets/ImportedFromBlender");
            if (!into.Replace('\\', '/').StartsWith("Assets"))
                throw new Exception("destination must be inside Assets/");
            var abs = Path.Combine(Directory.GetParent(Application.dataPath).FullName, into);
            Directory.CreateDirectory(abs);

            var name = Path.GetFileName(src);
            var destAbs = Path.Combine(abs, name);
            File.Copy(src, destAbs, true);
            var assetPath = (into.TrimEnd('/') + "/" + name).Replace('\\', '/');
            AssetDatabase.ImportAsset(assetPath, ImportAssetOptions.ForceUpdate);

            var obj = AssetDatabase.LoadAssetAtPath<UnityEngine.Object>(assetPath);
            if (obj == null)
                return $"Copied to {assetPath} but Unity did not import it as an asset. " +
                       "Check the format is one Unity understands (.fbx, .glb, .obj, .png).";

            var sub = AssetDatabase.LoadAllAssetsAtPath(assetPath);
            var meshes = sub.OfType<Mesh>().ToList();
            var mats = sub.OfType<Material>().ToList();
            var rig = sub.OfType<Avatar>().Any();
            var sb = new StringBuilder();
            sb.AppendLine($"Imported {assetPath}  ({new FileInfo(destAbs).Length / 1024} KB)");
            sb.AppendLine($"  meshes: {meshes.Count}  ({meshes.Sum(m => m.triangles.Length / 3):n0} tris total)");
            sb.AppendLine($"  materials: {mats.Count}  ({string.Join(", ", mats.Take(6).Select(m => m.name))})");
            sb.AppendLine($"  rig/avatar: {(rig ? "yes" : "no")}");

            if (Json.GetBool(a, "instantiate"))
            {
                var go = obj as GameObject;
                if (go != null)
                {
                    var inst = (GameObject)PrefabUtility.InstantiatePrefab(go);
                    Undo.RegisterCreatedObjectUndo(inst, "Claude import");
                    Selection.activeGameObject = inst;
                    EditorSceneManager.MarkSceneDirty(SceneManager.GetActiveScene());
                    sb.AppendLine($"  instantiated into the open scene as '{inst.name}' (undoable)");
                }
                else sb.AppendLine("  not instantiable (not a GameObject asset)");
            }
            return sb.ToString();
        }

        // ---------------------------------------------------------- screenshot

        static string Screenshot(string view, int width)
        {
            width = Mathf.Clamp(width, 320, 2560);
            int height = Mathf.RoundToInt(width * 9f / 16f);

            Camera cam = null;
            string which;
            if (view == "game")
            {
                cam = Camera.main ?? UnityEngine.Object.FindAnyObjectByType<Camera>();
                which = "game view (via " + (cam ? cam.name : "no camera") + ")";
                if (cam == null) throw new Exception("No camera in the scene to render a game view from.");
            }
            else
            {
                var sv = SceneView.lastActiveSceneView;
                if (sv == null || sv.camera == null)
                    throw new Exception("No active Scene view. Open one, or ask for view:\"game\".");
                cam = sv.camera;
                which = "scene view";
            }

            var rt = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32);
            var prevTarget = cam.targetTexture;
            var prevActive = RenderTexture.active;
            var tex = new Texture2D(width, height, TextureFormat.RGB24, false);
            try
            {
                cam.targetTexture = rt;
                cam.Render();
                RenderTexture.active = rt;
                tex.ReadPixels(new Rect(0, 0, width, height), 0, 0);
                tex.Apply();
            }
            finally
            {
                cam.targetTexture = prevTarget;
                RenderTexture.active = prevActive;
                rt.Release();
                UnityEngine.Object.DestroyImmediate(rt);
            }

            var png = tex.EncodeToPNG();
            UnityEngine.Object.DestroyImmediate(tex);
            var b64 = Convert.ToBase64String(png);
            // A JSON object, so the bridge recognises it and writes the file.
            return "{\"dataUrl\":" + Json.Str("data:image/png;base64," + b64) +
                   ",\"note\":" + Json.Str($"{which}, {width}x{height}") + "}";
        }

        // ----------------------------------------------------------- menu/play

        internal static string Menu(string item)
        {
            if (string.IsNullOrEmpty(item)) throw new Exception("menu item path required");
            var ok = EditorApplication.ExecuteMenuItem(item);
            return ok
                ? $"Executed menu item: {item}"
                : $"Unity refused the menu item '{item}'. It may not exist, or may be disabled in the current " +
                  "context (wrong window focused, nothing selected). Check the exact path including submenus.";
        }

        static string Play(string state)
        {
            switch (state)
            {
                case "play":
                    if (EditorApplication.isPlaying) return "Already in play mode.";
                    EditorApplication.isPlaying = true;
                    return "Entering play mode. Give it a second, then call unity_console for runtime errors.";
                case "stop":
                    if (!EditorApplication.isPlaying) return "Not in play mode.";
                    EditorApplication.isPlaying = false;
                    return "Exiting play mode.";
                case "pause":
                    EditorApplication.isPaused = !EditorApplication.isPaused;
                    return EditorApplication.isPaused ? "Paused." : "Unpaused.";
                default:
                    throw new Exception($"state must be play, stop or pause (got '{state}')");
            }
        }
    }
}
