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
        static readonly Regex Block = new Regex(@"```csharp\s*\n(.*?)```", RegexOptions.Singleline);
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
            int blocks = 0;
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
                    i++; blocks++;
                    EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                    var errs0 = ClaudeBridge.ErrorCount;
                    var r = CSharpRunner.Run(m.Groups[1].Value, false, Strict);
                    var newErrs = ClaudeBridge.ErrorCount - errs0;
                    var ok = r.Ok && newErrs == 0;
                    Debug.Log($"[GuideChecks] {(ok ? "PASS" : "FAIL")} {kv.Key} block {i} ({Math.Round(r.CompileMs)} ms compile): " +
                              ClaudeBridge.Trim(r.Output.Trim().Replace("\n", " | "), 300));
                    if (!ok) fails.Add($"{kv.Key} block {i}: " + (r.Ok ? newErrs + " console errors " + ClaudeBridge.ReadConsole("error", 3, false) : r.Output));
                    // Running is not looking right (12-19: the sky block ran clean and rendered green). With a GPU,
                    // save what the block made so a person or the agent can look: SmokeOut/guides/<guide>_<n>.jpg
                    if (ok && SystemInfo.graphicsDeviceType != UnityEngine.Rendering.GraphicsDeviceType.Null)
                    {
                        // No camera of its own (a sky or light example): look at the horizon instead of down at the ground.
                        GameObject tmp = null;
                        if (!Camera.main)
                        {
                            tmp = new GameObject("__guide_cam", typeof(Camera)) { tag = "MainCamera" };
                            tmp.transform.position = new Vector3(0, 2, -12);
                            tmp.transform.rotation = Quaternion.Euler(-4, 150, 0);   // toward the guides' sun side (yaw -40 + 180 + 10)
                        }
                        var look = LocalTools.Call("look", new Dictionary<string, object> { ["view"] = "game" });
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
            Debug.Log($"[GuideChecks] {blocks} code blocks; {(fails.Count == 0 ? "all passed" : fails.Count + " failed:\n" + string.Join("\n", fails))}");
            EditorApplication.Exit(fails.Count == 0 ? 0 : 1);
        }
    }
}
