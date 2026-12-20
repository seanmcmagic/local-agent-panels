// LocalAgentSmoke.cs — end-to-end test of the local-model panel, headless.
//
//   Unity.exe -batchmode -projectPath <proj> -executeMethod ClaudePanel.LocalAgentSmoke.Run
//             [-mcpPrompt "add a lit cube on a plane and look"] -logFile <log>
//
// No -quit and no -nographics: the editor loop must keep ticking (tools run from
// EditorApplication.update) and `look` needs a real graphics device. It opens no window.
// Drives LocalAgent, the same class the panel window draws, then writes
// <proj>/SmokeOut/report.json + the look images, saves the scene and exits.
// Exit code: 0 done, 3 watchdog (10 min), 4 setup error.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace ClaudePanel
{
    [InitializeOnLoad]
    public static class LocalAgentSmoke
    {
        // A play test recompiles the model's scripts mid-run (LocalAgent.Play.cs): the domain reloads, so the
        // smoke run saves its state before the reload and picks up watching afterwards.
        const string SmokeKey = "ClaudePanel.Smoke.State";

        static LocalAgentSmoke()
        {
            AssemblyReloadEvents.beforeAssemblyReload += () =>
            {
                if (_out == null) return;
                SessionState.SetString(SmokeKey, Json.Write(new Dictionary<string, object>
                {
                    ["out"] = _out, ["t0"] = _t0.ToString("o"), ["report"] = Report,
                    ["befores"] = new List<object> { _backendBefore, _serverBefore, _ctxBefore, _profBefore, _consentBefore },
                }));
            };
            var raw = SessionState.GetString(SmokeKey, "");
            if (raw.Length == 0) return;
            SessionState.EraseString(SmokeKey);
            if (!(Json.Parse(raw) is Dictionary<string, object> d)) return;
            _out = Json.GetStr(d, "out", null);
            _t0 = DateTime.Parse(Json.GetStr(d, "t0", DateTime.Now.ToString("o")), null, System.Globalization.DateTimeStyles.RoundtripKind);
            if (d.TryGetValue("report", out var r) && r is Dictionary<string, object> rd) foreach (var kv in rd) Report[kv.Key] = kv.Value;
            if (d.TryGetValue("befores", out var b) && b is List<object> bl && bl.Count >= 5)
            { _backendBefore = bl[0] as string; _serverBefore = bl[1] as string; _ctxBefore = bl[2] as string; _profBefore = bl[3] as string; _consentBefore = bl[4] as string; }
            Report["reloads"] = (Report.TryGetValue("reloads", out var n) ? Convert.ToInt32(n) : 0) + 1;
            EditorApplication.update += Watch;
        }

        static DateTime _t0;
        static string _out;
        static readonly Dictionary<string, object> Report = new Dictionary<string, object>();
        const double WatchdogSec = 600;
        static string _backendBefore, _serverBefore, _ctxBefore, _profBefore, _consentBefore;

        static void RestoreBackend()
        {
            if (_backendBefore != null && LocalAgent.Backend != _backendBefore) LocalAgent.Backend = _backendBefore;
            if (_serverBefore != null && LocalAgent.Server != _serverBefore) LocalAgent.Server = _serverBefore;
            if (_ctxBefore != null && LocalAgent.ContextPreset != _ctxBefore) LocalAgent.ContextPreset = _ctxBefore;
            if (_profBefore != null && ModelProfiles.Picked != _profBefore) ModelProfiles.Picked = _profBefore;
            if (_consentBefore != null) CloudConsent.Restore(LocalAgent.BackendClaude, _consentBefore);
        }

        public static void Run()
        {
            try
            {
                var args = Environment.GetCommandLineArgs();
                var i = Array.IndexOf(args, "-mcpPrompt");
                var prompt = i >= 0 && i + 1 < args.Length ? args[i + 1] : "add a lit cube on a plane and look";
                var bi = Array.IndexOf(args, "-mcpBackend");
                _backendBefore = LocalAgent.Backend;   // EditorPrefs are per user, not per project: put it back on exit
                if (bi >= 0 && bi + 1 < args.Length) LocalAgent.Backend = args[bi + 1];
                // Test-only overrides; EditorPrefs are per user, so the old values are put back on exit.
                _serverBefore = LocalAgent.Server; _ctxBefore = LocalAgent.ContextPreset;
                _profBefore = ModelProfiles.Picked;
                // -mcpConsent use|stay|none: test-only Claude consent record (put back on exit). Without it the stored
                // record decides, so a scripted switch to Claude never skips the card (LESSONS 8).
                var ki = Array.IndexOf(args, "-mcpConsent");
                if (ki >= 0 && ki + 1 < args.Length)
                {
                    _consentBefore = CloudConsent.Raw(LocalAgent.BackendClaude);
                    if (args[ki + 1] == "none") CloudConsent.Restore(LocalAgent.BackendClaude, null);
                    else CloudConsent.Set(LocalAgent.BackendClaude, args[ki + 1]);
                }
                // -mcpProfile <id>: point at a measured profile (its port and context preset), as the settings rows do.
                var pi = Array.IndexOf(args, "-mcpProfile");
                if (pi >= 0 && pi + 1 < args.Length)
                {
                    var prof = ModelProfiles.Models.FirstOrDefault(m => m.Id == args[pi + 1]);
                    if (prof == null) throw new Exception("no model profile " + args[pi + 1] + " in " + (ModelProfiles.Source ?? "model-profiles.json (not found)"));
                    ModelProfiles.Pick(prof);
                }
                var ni = Array.IndexOf(args, "-mcpNoTool");   // tests: leave one tool out (before/after runs)
                LocalAgent.DisabledTools.Clear();
                if (ni >= 0 && ni + 1 < args.Length) { foreach (var t in args[ni + 1].Split(',')) LocalAgent.DisabledTools.Add(t.Trim()); Report["disabled_tool"] = args[ni + 1]; }
                if (Array.IndexOf(args, "-mcpNoLookCheck") >= 0) { LocalAgent.LookCheckForce = false; Report["look_check"] = "off"; }
                var si = Array.IndexOf(args, "-mcpServer");
                if (si >= 0 && si + 1 < args.Length) LocalAgent.Server = args[si + 1];
                var ci = Array.IndexOf(args, "-mcpContext");
                if (ci >= 0 && ci + 1 < args.Length) LocalAgent.ContextPreset = args[ci + 1];
                Report["context_preset"] = LocalAgent.ContextPreset;
                Report["agent_core_text"] = AgentCore.TextSource;
                Report["profiles_source"] = ModelProfiles.Source ?? "";
                Report["profiles"] = ModelProfiles.Models.Select(m => (object)(m.Id + " :" + m.Port + " · " + ModelProfiles.Meta(m))).ToList();
                Report["profile"] = ModelProfiles.Active()?.Id ?? "";
                Report["preset_tokens"] = AgentCore.Presets.Select(p => (object)(p.Id + "=" + p.Tokens)).ToList();
                Report["backend"] = LocalAgent.Backend;

                _out = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "SmokeOut");
                if (Directory.Exists(_out)) Directory.Delete(_out, true);
                Directory.CreateDirectory(_out);

                Report["unity"] = Application.unityVersion;
                Report["graphics"] = SystemInfo.graphicsDeviceType.ToString() + " / " + SystemInfo.graphicsDeviceName;
                Report["server"] = LocalAgent.Server;
                Report["thinking"] = LocalAgent.Thinking;
                Report["prompt"] = prompt;
                Report["tool_count"] = LocalTools.Schemas().Count;
                Report["tool_names"] = LocalTools.Schemas().Cast<Dictionary<string, object>>()
                    .Select(t => (object)Json.GetStr((Dictionary<string, object>)t["function"], "name")).ToList();

                // run_csharp self-test, before the model gets it (MEASURED compile time).
                var ok = CSharpRunner.Run("var go = new GameObject(\"__probe\"); print(go.name + \" \" + Application.unityVersion); Object.DestroyImmediate(go);", false);
                var ok2 = CSharpRunner.Run("print(1 + 1);", false);
                var bad = CSharpRunner.Run("int x = \"no\";", false);
                var refused = CSharpRunner.Run("System.Diagnostics.Process.Start(\"notepad\");", false);
                Report["csharp_selftest"] = new Dictionary<string, object>
                {
                    ["probe_ok"] = ok.Ok, ["probe_out"] = ok.Output.Trim(), ["probe_compile_ms"] = Math.Round(ok.CompileMs),
                    ["second_compile_ms"] = Math.Round(ok2.CompileMs), ["second_out"] = ok2.Output.Trim(),
                    ["compile_error_reported"] = !bad.Ok, ["compile_error_text"] = ClaudeBridge.Trim(bad.Output, 300),
                    ["system_code_refused"] = refused.Refused,
                };

                EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                LocalAgent.NewChat();
                _t0 = DateTime.Now;
                if (!LocalAgent.Send(prompt)) throw new Exception("LocalAgent.Send refused the prompt");
                // Windowed run (no -batchmode): show the panel, so a screen recording sees what a user would.
                if (!Application.isBatchMode) { LocalPanelWindow.Open(); Report["windowed"] = true; }
                EditorApplication.update += Watch;
            }
            catch (Exception e)
            {
                Debug.LogError("[LocalAgentSmoke] setup failed: " + e);
                RestoreBackend();
                EditorApplication.Exit(4);
            }
        }

        // -mcpRecord: a real-time build video. Each time a step lands, an overview frame of the scene is saved with
        // the wall-clock time and the latest chat line (SmokeOut/rec/frames.tsv); tools/ turn it into an MP4 where
        // every frame stays up as long as it really did.
        static bool Recording => Array.IndexOf(Environment.GetCommandLineArgs(), "-mcpRecord") >= 0 || Array.IndexOf(Environment.GetCommandLineArgs(), "-mcpProfile") >= 0;   // live runs always record
        static int _recSteps = -1, _recN;
        static double _recLast;

        static void RecordFrame()
        {
            if (!Recording || EditorApplication.isPlayingOrWillChangePlaymode) return;
            var n = LocalAgent.ToolTrace.Count;
            if (n == _recSteps || EditorApplication.timeSinceStartup - _recLast < 0.25) return;
            _recSteps = n; _recLast = EditorApplication.timeSinceStartup;
            var dir = Path.Combine(_out, "rec"); Directory.CreateDirectory(dir);
            if (_recN == 0) _recN = Directory.GetFiles(dir, "f_*.jpg").Length;   // carry on after a reload
            var go = new GameObject("__rec_cam") { hideFlags = HideFlags.HideAndDontSave };
            try
            {
                var cam = go.AddComponent<Camera>(); cam.fieldOfView = 50; cam.clearFlags = CameraClearFlags.Skybox;
                LocalTools.EnablePost(cam);
                var b = LocalTools.SceneBounds();
                var radius = Mathf.Max(1f, b.extents.magnitude);
                var dist = radius / Mathf.Sin(25f * Mathf.Deg2Rad) * 0.95f;
                cam.transform.position = b.center + new Vector3(-0.8f, 0.7f, -1f).normalized * dist;
                cam.transform.LookAt(b.center);
                cam.nearClipPlane = 0.05f; cam.farClipPlane = dist + radius * 4 + 1500;
                var tex = LocalTools.RenderCam(cam, 960, 540);
                var file = $"f_{++_recN:0000}.jpg";
                File.WriteAllBytes(Path.Combine(dir, file), tex.EncodeToJPG(85));
                UnityEngine.Object.DestroyImmediate(tex);
                var chat = LocalAgent.Snapshot().LastOrDefault();
                var line = (chat.Kind + ": " + chat.Text).Replace('\t', ' ').Replace('\n', ' ').Replace('\r', ' ');
                File.AppendAllText(Path.Combine(dir, "frames.tsv"), $"{file}\t{(DateTime.Now - _t0).TotalSeconds:0.00}\t{ClaudeBridge.Trim(line, 140)}\n");
            }
            catch (Exception e) { Debug.Log("[LocalAgentSmoke] record frame failed: " + e.Message); }
            finally { UnityEngine.Object.DestroyImmediate(go); }
        }

        static int _viewSteps = -1;

        // Windowed test runs only: keep the Scene view aimed at the whole build so a screen recording shows each step.
        static void AimSceneView()
        {
            if (Application.isBatchMode || LocalAgent.ToolTrace.Count == _viewSteps || EditorApplication.isPlayingOrWillChangePlaymode) return;
            _viewSteps = LocalAgent.ToolTrace.Count;
            var sv = SceneView.lastActiveSceneView ?? (SceneView.sceneViews.Count > 0 ? (SceneView)SceneView.sceneViews[0] : null);
            var sb = LocalTools.SceneBounds();
            if (sv == null || sb.size.sqrMagnitude < 0.01f) return;
            sv.LookAt(sb.center, Quaternion.Euler(30f, 40f, 0f), Mathf.Max(2f, sb.extents.magnitude * 1.1f), false, true);
            sv.Repaint();
        }

        static void Watch()
        {
            RecordFrame();
            AimSceneView();
            var secs = (DateTime.Now - _t0).TotalSeconds;
            var timedOut = secs > WatchdogSec;
            if ((LocalAgent.Busy || LocalAgent.ResumePending || EditorApplication.isCompiling || EditorApplication.isPlayingOrWillChangePlaymode) && !timedOut) return;
            EditorApplication.update -= Watch;
            if (timedOut) LocalAgent.Stop();

            Report["total_seconds"] = Math.Round(secs, 1);
            Report["timed_out"] = timedOut;
            Report["model"] = LocalAgent.Model;
            Report["chat"] = LocalAgent.Snapshot().Select(e => (object)(e.Kind + ": " + e.Text)).ToList();
            Report["tool_trace"] = LocalAgent.ToolTrace.Cast<object>().ToList();
            Report["progress"] = LocalAgent.Progress;
            Report["budget"] = LocalAgent.Budget;
            if (LocalAgent.IsCloud)
            {
                Report["consent"] = LocalAgent.LastRun.Consent;   // spec: every cloud run carries its record (null = a bug)
                Report["refused"] = LocalAgent.LastRun.Refused.Cast<object>().ToList();
            }
            Report["auto_frame"] = LocalAgent.LastRun.AutoFrame;
            Report["play_checks"] = LocalAgent.LastRun.PlayChecks.Cast<object>().ToList();
            Report["look_checks"] = LocalAgent.LastRun.LookChecks.Cast<object>().ToList();
            Report["gpu_wait"] = LocalAgent.LastRun.GpuWait;
            Report["forced_ticks"] = LocalAgent.ForcedTicks;   // keep-ticking while busy (unfocused editor)
            Report["long_build"] = new Dictionary<string, object>
            {
                ["cutoffs"] = LocalAgent.LastRun.Cutoffs, ["stuck"] = LocalAgent.LastRun.Stuck,
                ["stall_warn_round"] = LocalAgent.LastRun.StallWarnRound, ["stall_stop_round"] = LocalAgent.LastRun.StallStopRound,
                ["reminders"] = LocalAgent.LastRun.Reminders, ["progress_refreshes"] = LocalAgent.LastRun.ProgressRefreshes,
                ["compactions"] = LocalAgent.LastRun.Compactions.Cast<object>().ToList(),
            };
            Report["rounds"] = LocalAgent.Stats.Select(s => (object)new Dictionary<string, object>
            {
                ["round"] = s.Round, ["wall_ms"] = Math.Round(s.WallMs), ["prompt_tokens"] = s.PromptTokens,
                ["completion_tokens"] = s.CompletionTokens, ["prompt_ms"] = Math.Round(s.PromptMs),
                ["predicted_ms"] = Math.Round(s.PredictedMs), ["tok_per_s"] = Math.Round(s.PredictedPerSec, 1),
                ["tool_calls"] = s.ToolCalls,
            }).ToList();
            Report["scene_after"] = Ops.SceneInfo(3);
            Report["last_look"] = LocalAgent.LastLookPath;
            Report["console_errors"] = ClaudeBridge.ReadConsole("error", 10, false);
            try
            {
                // The overview-camera path of look (no Scene view in batch mode), whatever the model chose.
                var ov = LocalTools.Call("look", new Dictionary<string, object> { ["view"] = "scene" });
                Report["overview_look"] = ov.Text + " | " + ov.ImagePath;
            }
            catch (Exception e) { Report["overview_look"] = "FAILED: " + e.Message; }

            // Direct-call sweep (no model) over the tool paths the request may not have used.
            var sweep = new List<object>();
            void Try(string tool, string argsJson)
            {
                try
                {
                    var r = LocalTools.Call(tool, (Dictionary<string, object>)Json.Parse(argsJson));
                    sweep.Add($"{(r.Ok ? "OK  " : "FAIL")} {tool} {argsJson} => {ClaudeBridge.Trim(r.Text, 220)}");
                }
                catch (Exception e) { sweep.Add($"EXC  {tool} {argsJson} => {e.GetType().Name}: {e.Message}"); }
            }
            Try("create_object", "{\"kind\":\"point_light\",\"name\":\"SweepLamp\",\"position\":[2,2,0],\"color\":\"#ffaa66\",\"intensity\":3}");
            Try("create_object", "{\"kind\":\"sphere\",\"name\":\"SweepBall\",\"position\":[1,0.5,1],\"parent\":\"SweepLamp\"}");
            Try("modify_object", "{\"name\":\"SweepLamp\",\"look_at\":\"SweepBall\",\"properties\":{\"Light.range\":12,\"Light.type\":\"Spot\"}}");
            Try("modify_object", "{\"name\":\"SweepBall\",\"color\":\"#22cc88\",\"add_component\":\"Rigidbody\",\"properties\":{\"Rigidbody.mass\":5},\"parent\":\"\"}");
            Try("modify_object", "{\"name\":\"SweepBall\",\"active\":false}");
            Try("modify_object", "{\"name\":\"NoSuchThing\",\"position\":[0,0,0]}");
            Try("create_object", "{\"kind\":\"camera\",\"name\":\"SweepCam\",\"position\":[4,3,-5],\"look_at\":\"SweepLamp\"}");
            Try("modify_object", "{\"name\":\"SweepCam\",\"delete\":true}");
            Try("menu_item", "{\"path\":\"GameObject/Create Empty\"}");
            Try("menu_item", "{\"path\":\"Nope/Not A Menu\"}");
            Try("read_console", "{\"level\":\"all\",\"limit\":5}");
            Try("modify_object", "{\"name\":\"SweepBall\",\"delete\":true}");
            Try("modify_object", "{\"name\":\"SweepLamp\",\"delete\":true}");
            Report["tool_sweep"] = sweep;

            try
            {
                var looks = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "Temp", "ClaudePanel");
                if (Directory.Exists(looks))
                    foreach (var f in Directory.GetFiles(looks, "look_*.jpg"))
                        File.Copy(f, Path.Combine(_out, Path.GetFileName(f)), true);
                Directory.CreateDirectory(Path.Combine(Application.dataPath, "Scenes"));
                EditorSceneManager.SaveScene(UnityEngine.SceneManagement.SceneManager.GetActiveScene(), "Assets/Scenes/LocalPanelSmoke.unity");
            }
            catch (Exception e) { Report["save_error"] = e.Message; }

            File.WriteAllText(Path.Combine(_out, "report.json"), Json.Write(Report));
            Debug.Log("[LocalAgentSmoke] done in " + secs.ToString("0.0") + " s -> " + _out);
            RestoreBackend();
            EditorApplication.Exit(timedOut ? 3 : 0);
        }
    }
}
