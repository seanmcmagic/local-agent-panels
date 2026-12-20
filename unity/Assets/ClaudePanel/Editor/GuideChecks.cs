// Headless check of the guides (no model, no GPU):
//   Unity.exe -batchmode -nographics -projectPath <proj> -executeMethod ClaudePanel.GuideChecks.Run
// Every Guides/*.md needs a "# name: summary" first line that matches its file name, and every ```csharp
// block in it must compile and run through run_csharp's own runner in a fresh empty scene with no new console
// errors. Exit 0 = all pass, 1 = a failure (listed in the log). Assets a block creates are deleted afterwards.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Object = UnityEngine.Object;

namespace ClaudePanel
{
    public static class GuideChecks
    {
        // ```csharp runs everywhere; ```csharp-urp / ```csharp-builtin only in that render pipeline;
        // ```csharp-probuilder only where the ProBuilder package is installed.
        static readonly Regex Block = new Regex(@"```csharp(-urp|-builtin|-probuilder)?\s*\n(.*?)```", RegexOptions.Singleline);
        static bool HasProBuilder => Type.GetType("UnityEngine.ProBuilder.ProBuilderMesh, Unity.ProBuilder") != null;
        static bool Urp => UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline != null;
        // A whole script file the guide tells the agent to write into Assets: compiled, not run.
        static readonly Regex ScriptBlock = new Regex(@"```csharp-script\s*\n(.*?)```", RegexOptions.Singleline);
        // Deprecated API (CS0618) fails the check, so a guide never teaches what 6.7 marks obsolete.
        const string Strict = "-warn:4 -warnaserror+:CS0618";
        // Scripts are compiled once per input backend that is installed here (the legacy one always is).
        static string Defines() =>
            "-define:ENABLE_LEGACY_INPUT_MANAGER" + (Type.GetType("UnityEngine.InputSystem.InputSystem, Unity.InputSystem") != null ? ";ENABLE_INPUT_SYSTEM" : "");

        public static void Run()
        {
            var fails = new List<string>();
            int blocks = 0, skipped = 0;
            var before = new HashSet<string>(AssetDatabase.GetAllAssetPaths());
            // The strict check must itself work: an obsolete call has to fail it.
            var probe = CSharpRunner.Run("var c = Object.FindObjectsOfType<Camera>(); print(c.Length);", false, Strict);
            Debug.Log($"[GuideChecks] {(probe.Ok ? "FAIL" : "PASS")} strict probe (FindObjectsOfType must be refused): {ClaudeBridge.Trim(probe.Output.Trim(), 200)}");
            if (probe.Ok) fails.Add("strict probe: an obsolete API compiled, so CS0618 is not being caught");
            var all = Guides.All();
            Debug.Log($"[GuideChecks] {all.Count} guides in {Guides.Dir}");
            if (all.Count == 0) fails.Add("no guides found");
            foreach (var kv in all)
            {
                var text = File.ReadAllText(kv.Value.path);
                var first = text.Split('\n')[0].Trim();
                if (!first.StartsWith("# " + kv.Key + ":")) fails.Add($"{kv.Key}: first line must be '# {kv.Key}: summary', is '{first}'");
                var n = text.Replace("\r", "").Length;   // line endings differ by checkout
                if (n > 6000) fails.Add($"{kv.Key}: {n} chars, keep a guide under 6000 (it goes into the model's context)");
                int i = 0;
                foreach (Match m in Block.Matches(text))
                {
                    i++;
                    var tag = m.Groups[1].Value;
                    if ((tag == "-urp" && !Urp) || (tag == "-builtin" && Urp) || (tag == "-probuilder" && !HasProBuilder))
                    {
                        Debug.Log($"[GuideChecks] SKIP {kv.Key} block {i} (csharp{tag}; this project is {(Urp ? "URP" : "Built-in")})");
                        skipped++;
                        continue;
                    }
                    blocks++;
                    EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                    var errs0 = ClaudeBridge.ErrorCount;
                    var r = CSharpRunner.Run(m.Groups[2].Value, false, Strict);
                    var newErrs = ClaudeBridge.ErrorCount - errs0;
                    var ok = r.Ok && newErrs == 0;
                    Debug.Log($"[GuideChecks] {(ok ? "PASS" : "FAIL")} {kv.Key} block {i} ({Math.Round(r.CompileMs)} ms compile): " +
                              ClaudeBridge.Trim(r.Output.Trim().Replace("\n", " | "), 300));
                    if (!ok) fails.Add($"{kv.Key} block {i}: " + (r.Ok ? newErrs + " console errors " + ClaudeBridge.ReadConsole("error", 3, false) : r.Output));
                    // Running is not looking right (12-19: the sky block ran clean and rendered green). With a GPU,
                    // save what the block made so a person or the agent can look: SmokeOut/guides/<guide>_<n>.jpg
                    if (ok && SystemInfo.graphicsDeviceType != UnityEngine.Rendering.GraphicsDeviceType.Null)
                    {
                        // No camera and nothing to see (a sky or light example): look at the horizon, not down at the
                        // ground. Objects but no camera: the overview frames them.
                        GameObject tmp = null;
                        var hasObjects = Object.FindObjectsByType<Renderer>(FindObjectsInactive.Exclude).Length > 0;
                        if (!Camera.main && !hasObjects)
                        {
                            tmp = new GameObject("__guide_cam", typeof(Camera)) { tag = "MainCamera" };
                            LocalTools.EnablePost(tmp.GetComponent<Camera>());
                            tmp.transform.position = new Vector3(0, 2, -12);
                            tmp.transform.rotation = Quaternion.Euler(-4, 150, 0);   // toward the guides' sun side (yaw -40 + 180 + 10)
                        }
                        var look = LocalTools.Call("look", new Dictionary<string, object> { ["view"] = Camera.main ? "game" : "scene" });
                        if (look.Magenta > 0.01f)
                        {
                            fails.Add($"{kv.Key} block {i}: {look.Magenta * 100:0}% magenta in the render (a shader this pipeline lacks)");
                            Debug.Log($"[GuideChecks] FAIL {kv.Key} block {i}: render is {look.Magenta * 100:0}% magenta");
                        }
                        if (tmp != null) Object.DestroyImmediate(tmp);
                        var src = (look.ImagePath ?? "").Split(new[] { " (" }, StringSplitOptions.None)[0];
                        if (look.Ok && File.Exists(src))
                        {
                            var dir = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "SmokeOut", "guides");
                            Directory.CreateDirectory(dir);
                            File.Copy(src, Path.Combine(dir, $"{kv.Key}_{i}.jpg"), true);
                        }
                    }
                }
                foreach (Match m in ScriptBlock.Matches(text))
                {
                    i++; blocks++;
                    var err = CSharpRunner.CompileSource(m.Groups[1].Value, Strict + " " + Defines());
                    Debug.Log($"[GuideChecks] {(err == null ? "PASS" : "FAIL")} {kv.Key} script block {i} ({Defines()}): {err ?? "compiles"}");
                    if (err != null) fails.Add($"{kv.Key} script block {i}: {err}");
                }
            }
            // Leave the project as it was: delete assets the examples made.
            var made = AssetDatabase.GetAllAssetPaths().Where(p => p.StartsWith("Assets/") && !before.Contains(p))
                .OrderByDescending(p => p.Length).ToList();
            foreach (var p in made) AssetDatabase.DeleteAsset(p);
            Debug.Log($"[GuideChecks] cleaned up {made.Count} assets: {string.Join(", ", made)}");
            Debug.Log($"[GuideChecks] {(Urp ? "URP" : "Built-in")}: {blocks} code blocks run, {skipped} skipped (other pipeline or package missing); {(fails.Count == 0 ? "all passed" : fails.Count + " failed:\n" + string.Join("\n", fails))}");
            EditorApplication.Exit(fails.Count == 0 ? 0 : 1);
        }
    }
}
