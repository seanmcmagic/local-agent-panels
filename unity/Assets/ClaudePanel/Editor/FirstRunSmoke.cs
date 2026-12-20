// FirstRunSmoke.cs — headless test of the first-run "Connect a model" flow (FirstRun.cs). No model, no window.
//   set MCP_DETECT=http://127.0.0.1:9/v1
//   Unity.exe -batchmode -projectPath <proj> -executeMethod ClaudePanel.FirstRunSmoke.Run -logFile firstrun.log
// Steps (the same as blender/addon_local/tools/firstrun_test.py):
//   1. nothing answers -> FirstRun.Setup;  2. Try it without a model runs the scripted demo through the real tools;
//   3. New chat after the demo -> setup again, the saved server untouched;  4. a server starts + Check again ->
//   the server setting switches to it;  5. a saved server that goes down later is not swapped behind the user's back.
// Writes <project>/SmokeOut/firstrun.json (and the demo's look image) and exits 0 only when every check passes.
// The saved server setting is put back on exit (EditorPrefs are per user, not per project).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace ClaudePanel
{
    public static class FirstRunSmoke
    {
        static readonly List<object> Checks = new List<object>();
        static string _out, _serverBefore, _backendBefore;
        static int _step;
        static double _t0, _stepT;
        static FirstRun.DemoServer _stand, _other;
        const string Dead = "http://127.0.0.1:9/v1";

        static void Check(string name, bool ok, string detail = "")
        {
            Checks.Add(new Dictionary<string, object> { ["name"] = name, ["ok"] = ok, ["detail"] = detail ?? "" });
            Debug.Log($"[FirstRunSmoke] {(ok ? "PASS" : "FAIL")} {name} {detail}");
        }

        public static void Run()
        {
            _out = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "SmokeOut");
            Directory.CreateDirectory(_out);
            _serverBefore = LocalAgent.Server;
            _backendBefore = LocalAgent.Backend;
            LocalAgent.Backend = LocalAgent.BackendLocal;
            Environment.SetEnvironmentVariable("MCP_DETECT", Dead);
            LocalAgent.Server = Dead;
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            FirstRun.Load();
            Check("providers.json found", FirstRun.Loaded && FirstRun.Presets.Any(p => p.Id == "lmstudio"),
                string.Join(",", FirstRun.Presets.Select(p => p.Id)));
            Check("four VRAM rows", FirstRun.Tiers.Count == 4);
            LocalAgent.NewChat();
            LocalAgent.CheckOnline();
            _t0 = _stepT = EditorApplication.timeSinceStartup;
            EditorApplication.update += Tick;
        }

        static bool Waited(double s) => EditorApplication.timeSinceStartup - _stepT > s;
        static void Next() { _step++; _stepT = EditorApplication.timeSinceStartup; }

        static void Tick()
        {
            try
            {
                if (EditorApplication.timeSinceStartup - _t0 > 180) { Check("finished in 3 minutes", false); Finish(); return; }
                switch (_step)
                {
                    case 0:   // nothing answers
                        if (FirstRun.Setup && !FirstRun.Detecting)
                        {
                            Check("setup screen when no model answers", LocalAgent.Online == false);
                            Check("GPU read (or honestly unknown)", FirstRun.GpuGb >= 0, $"{FirstRun.GpuName} {FirstRun.GpuGb} GB, tier {FirstRun.MyTier?.Label}");
                            Check("demo starts", LocalAgent.StartDemo());
                            Next();
                        }
                        else if (Waited(30)) { Check("setup screen when no model answers", false, "timed out"); Finish(); }
                        break;
                    case 1:   // the demo
                        if (!LocalAgent.Busy && Waited(1))
                        {
                            var names = new[] { "floor", "table_top", "leg_lb", "leg_rf", "mug", "sun", "demo_camera" };
                            var missing = names.Where(n => GameObject.Find(n) == null).ToList();
                            Check("demo built the scene with the real tools", missing.Count == 0, "missing: " + string.Join(",", missing));
                            var log = LocalAgent.Snapshot();
                            Check("demo says it was scripted", log.Any(e => e.Kind == "info" && (e.Text ?? "").Contains("scripted demo")));
                            var errs = log.Where(e => e.Kind == "error").Select(e => e.Text).ToList();
                            Check("demo ran without errors", errs.Count == 0, string.Join(" | ", errs));
                            Check("demo is on, labelled", LocalAgent.InDemo && LocalAgent.Model == FirstRun.DemoModelId, LocalAgent.Model);
                            Check("demo address never saved", LocalAgent.Server == Dead, LocalAgent.Server);
                            if (File.Exists(LocalAgent.LastLookPath)) File.Copy(LocalAgent.LastLookPath, Path.Combine(_out, "firstrun_demo_look" + Path.GetExtension(LocalAgent.LastLookPath)), true);
                            LocalAgent.NewChat();
                            Next();
                        }
                        else if (Waited(90)) { Check("demo finishes", false, "timed out"); Finish(); }
                        break;
                    case 2:   // New chat -> setup again
                        if (!LocalAgent.InDemo && LocalAgent.Online == false && FirstRun.Setup && Waited(1))
                        {
                            Check("New chat after the demo shows setup again", true);
                            _stand = new FirstRun.DemoServer("unity");
                            var b = _stand.Start();
                            Environment.SetEnvironmentVariable("MCP_DETECT", b);
                            LocalAgent.CheckAgain();
                            Next();
                        }
                        else if (Waited(20)) { Check("New chat after the demo shows setup again", false, $"demo={LocalAgent.InDemo} online={LocalAgent.Online} setup={FirstRun.Setup}"); Finish(); }
                        break;
                    case 3:   // Check again connects
                        if (LocalAgent.Online == true && LocalAgent.Server == _stand.Base)
                        {
                            Check("Check again switches to the server that started", true, LocalAgent.Server);
                            Check("says what it connected to", FirstRun.Found.Contains("Connected to"), FirstRun.Found);
                            Check("setup screen gone", !FirstRun.Setup);
                            _stand.Stop();
                            _other = new FirstRun.DemoServer("unity");
                            Environment.SetEnvironmentVariable("MCP_DETECT", _other.Start());
                            LocalAgent.CheckOnline();
                            Next();
                        }
                        else if (Waited(20)) { Check("Check again switches to the server that started", false, $"{LocalAgent.Server} online={LocalAgent.Online}"); Finish(); }
                        break;
                    case 4:   // saved server down: no silent swap
                        if (LocalAgent.Online == false && Waited(3))
                        {
                            Check("a saved server that is down is not swapped behind the user's back", LocalAgent.Server == _stand.Base, LocalAgent.Server);
                            Finish();
                        }
                        else if (Waited(20)) { Check("saved server reported offline", false); Finish(); }
                        break;
                }
            }
            catch (Exception e) { Check("no exception", false, e.ToString()); Finish(); }
        }

        static void Finish()
        {
            EditorApplication.update -= Tick;
            _stand?.Stop(); _other?.Stop();
            LocalAgent.EndDemo();
            LocalAgent.Server = _serverBefore;
            LocalAgent.Backend = _backendBefore;
            var ok = Checks.All(c => (bool)((Dictionary<string, object>)c)["ok"]);
            File.WriteAllText(Path.Combine(_out, "firstrun.json"), Json.Write(new Dictionary<string, object>
            {
                ["ok"] = ok, ["checks"] = Checks, ["unity"] = Application.unityVersion,
                ["log"] = LocalAgent.Snapshot().Select(e => (object)(e.Kind + ": " + e.Text)).ToList(),
            }));
            Debug.Log($"[FirstRunSmoke] {(ok ? "ALL PASS" : "FAILED")} {Checks.Count(c => (bool)((Dictionary<string, object>)c)["ok"])}/{Checks.Count}");
            EditorApplication.Exit(ok ? 0 : 1);
        }
    }
}
