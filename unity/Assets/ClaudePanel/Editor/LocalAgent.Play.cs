// LocalAgent.Play.cs — the play tool: the model plays its own game in play mode with fake input and checks the controls.
//
// Ideas from the three.js panel's controls check (threejs/js/controls-check.js, same repo): press each action like a
// player, judge the direction on screen (camera-flattened forward and right), run look inputs both ways so camera
// drift cancels out. Unity specifics:
// - The model's scripts only compile after a run (reloads are held while it works, PendingAttach.cs). So when the
//   play tool finds new or changed scripts, it saves the pending call, ends the run, lets Unity compile and reload,
//   and then the panel carries on with the play test (ResumeAfterReload below). The chat is saved across the reload.
// - Play mode starts without a domain reload (Enter Play Mode Options, put back afterwards), so this thread lives on.
// - Times are game time (Time.time), not wall time: a headless editor ran 1 s of wall time as 0.43 s of game time.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using UnityEditor;
using UnityEditor.Compilation;
using UnityEngine;
using Object = UnityEngine.Object;

namespace ClaudePanel
{
    /// <summary>When this domain loaded: a script written after it is not compiled into it yet.</summary>
    [InitializeOnLoad]
    static class DomainStamp
    {
        public static readonly DateTime At = DateTime.Now;
        static DomainStamp() { }
    }

    /// <summary>After the reload that compiled the model's scripts, carry on with the play test it asked for.</summary>
    [InitializeOnLoad]
    static class ResumeAfterReload
    {
        static ResumeAfterReload() { EditorApplication.delayCall += Check; }

        static void Check()
        {
            if (!LocalAgent.ResumePending) return;
            if (EditorApplication.isCompiling || EditorApplication.isUpdating || PendingAttach.Lines().Count > 0)
            { EditorApplication.delayCall += Check; return; }
            LocalAgent.ResumeNow(false);
        }
    }

    public static partial class LocalAgent
    {
        const string ResumeKey = "ClaudePanel.Local.Resume";
        static volatile bool _resumeQueued;    // this run ends so Unity can compile; set on the agent thread
        static double _resumeIdleSince;

        /// <summary>A play test is waiting for Unity to compile and reload (main thread only).</summary>
        public static bool ResumePending => !string.IsNullOrEmpty(SessionState.GetString(ResumeKey, ""));

        static bool ScriptsChanged()
        {
            if (PendingAttach.Lines().Count > 0) return true;
            foreach (var f in Directory.GetFiles("Assets", "*.cs", SearchOption.AllDirectories))
            {
                var p = f.Replace('\\', '/');
                if (p.Contains("/ClaudePanel/")) continue;
                if (File.GetLastWriteTime(f) > DomainStamp.At) return true;
            }
            return false;
        }

        /// <summary>Main thread, from Pump after the run ended: compile now (the reload resumes the run), or resume
        /// here if no reload comes (the scripts failed to compile, or there was nothing new to compile).</summary>
        static void PumpResume()
        {
            if (Busy || !ResumePending) return;
            if (!SessionState.GetBool(ResumeKey + ".asked", false))
            {
                // Ask once per play call: the flag survives the reload, so the new domain does not ask again (that looped).
                SessionState.SetBool(ResumeKey + ".asked", true);
                _resumeIdleSince = EditorApplication.timeSinceStartup;
                AssetDatabase.Refresh();
                CompilationPipeline.RequestScriptCompilation();
                return;
            }
            if (_resumeIdleSince == 0) return;   // new domain after the reload: ResumeAfterReload carries on
            if (EditorApplication.isCompiling || EditorApplication.isUpdating) { _resumeIdleSince = EditorApplication.timeSinceStartup; return; }
            if (EditorApplication.timeSinceStartup - _resumeIdleSince > 3) ResumeNow(EditorUtility.scriptCompilationFailed);
        }

        /// <summary>Main thread: take the saved play call and carry on with the run.</summary>
        public static void ResumeNow(bool compileFailed)
        {
            var raw = SessionState.GetString(ResumeKey, "");
            SessionState.EraseString(ResumeKey);
            SessionState.EraseBool(ResumeKey + ".asked");
            _resumeIdleSince = 0;
            if (Busy || !(Json.Parse(raw) is Dictionary<string, object> d)) return;
            var id = Json.GetStr(d, "id", "play");
            var args = d.TryGetValue("args", out var a) ? a as Dictionary<string, object> : null;
            var attached = SessionState.GetString(PendingAttach.DoneKey, "");
            SessionState.EraseString(PendingAttach.DoneKey);
            string prefix;
            if (compileFailed)
                prefix = "Your scripts did not compile, so the game could not be played. " +
                         ClaudeBridge.ReadConsole("error", 5, false) + "\nFix the errors, then call play again.";
            else
                prefix = "Unity compiled your scripts." + (attached.Length > 0 ? " " + attached : "");
            _server = Server; _thinking = Thinking; _preset = ContextPreset; _lookCheckOn = LookCheckForce ?? LookCheckOn;
            InitBackend();
            Log("info", compileFailed ? "The scripts did not compile; the model is told." : "Scripts compiled; carrying on with the play test.");
            Busy = true;
            if (!_reloadLocked) { EditorApplication.LockReloadAssemblies(); _reloadLocked = true; }
            _stop = false;
            var th = new Thread(() => Run(null, (id, args ?? new Dictionary<string, object>(), prefix, compileFailed)))
                { IsBackground = true, Name = "MCP local agent (resumed)" };
            th.Start();
        }

        /// <summary>Tests only: tool names left out of the next runs (before/after comparisons).</summary>
        public static readonly HashSet<string> DisabledTools = new HashSet<string>();

        /// <summary>Run the controls check outside a chat run (a judge for tests, or a button). Call from a background
        /// thread; the editor must not be busy and the scripts must already be compiled.</summary>
        public static LocalTools.Result CheckControls(string mode) =>
            PlayTool(new Dictionary<string, object> { ["action"] = "controls", ["mode"] = mode }, "judge", true);

        // ------------------------------------------------------------------ tool

        static LocalTools.Result PFail(string text, string summary) => new LocalTools.Result { Ok = false, Text = text, Summary = summary };

        /// <summary>Agent thread. Text == null: the run must end so Unity can compile first (the call is saved).</summary>
        static LocalTools.Result PlayTool(Dictionary<string, object> a, string callId, bool afterCompile)
        {
            if (LocalTools.PlayInput == null)
                return PFail("Simulated input needs the Input System package (com.unity.inputsystem, built into Unity 6.7) and " +
                             "Player Settings > Active Input Handling set to Both or Input System. This project has neither, so the " +
                             "game cannot be played from here. Tell the user to press Play and try the controls; do not say they work.",
                             "Play test needs the Input System");
            if (!afterCompile && OnMain(() => ScriptsChanged()))
            {
                OnMain(() =>
                {
                    SessionState.SetString(ResumeKey, Json.Write(new Dictionary<string, object> { ["id"] = callId, ["args"] = a }));
                    return 0;
                });
                _resumeQueued = true;
                Log("info", "Compiling the new scripts first; the play test carries on after that.", "play");
                return new LocalTools.Result { Ok = true, Text = null };
            }
            var action = Json.GetStr(a, "action", "controls") ?? "controls";
            var mode = (Json.GetStr(a, "mode", "third-person") ?? "third-person").ToLowerInvariant();
            string setup = null;
            try
            {
                setup = OnMain(() => PlaySetup());
                if (setup != null) return PFail(setup, "Play test: no player");
                EnterPlay();
                return action == "playtest" ? Playtest(a) : Controls(mode);
            }
            catch (Exception e) { return PFail("Play test failed: " + e.Message, "Play test failed"); }
            finally { if (setup == null) ExitPlay(); }
        }

        static Transform _hero;
        static string _oldInputNote;

        static string PlaySetup()
        {
            var go = GameObject.Find("player") ?? GameObject.Find("Player");
            if (go == null) try { go = GameObject.FindWithTag("Player"); } catch { /* no Player tag */ }
            if (go == null) return "No player found: name the object the player controls \"player\" (or tag it Player), then call play again.";
            if (Camera.main == null) return "No camera tagged MainCamera: the game needs one to be played.";
            _hero = go.transform;
            _oldInputNote = null;
            foreach (var mb in go.GetComponentsInChildren<MonoBehaviour>(true).Concat(Camera.main.GetComponents<MonoBehaviour>()))
            {
                if (mb == null) continue;
                var ms = MonoScript.FromMonoBehaviour(mb);
                var path = ms != null ? AssetDatabase.GetAssetPath(ms) : null;
                if (string.IsNullOrEmpty(path) || !path.StartsWith("Assets/")) continue;
                var src = File.ReadAllText(path);
                if (System.Text.RegularExpressions.Regex.IsMatch(src, @"\bInput\.Get(Axis|AxisRaw|Key|KeyDown|Button|ButtonDown|MouseButton)\b") && !src.Contains("UnityEngine.InputSystem"))
                    _oldInputNote = $"{Path.GetFileName(path)} reads the old Input Manager (Input.GetAxis / GetKey), which fake input cannot press. " +
                                    "Read Keyboard.current, Mouse.current and Gamepad.current from the Input System instead (guide player-controls).";
            }
            return null;
        }

        static (bool on, EnterPlayModeOptions opts) _savedPlay;
        static int _savedFps;

        static void EnterPlay()
        {
            OnMain(() =>
            {
                _savedPlay = (EditorSettings.enterPlayModeOptionsEnabled, EditorSettings.enterPlayModeOptions);
                EditorSettings.enterPlayModeOptionsEnabled = true;
                EditorSettings.enterPlayModeOptions = EnterPlayModeOptions.DisableDomainReload;
                // Play at a normal 60 fps: a headless editor otherwise runs thousands of tiny frames (MEASURED 12-20),
                // which a real player never sees and which broke CharacterController jumps.
                _savedFps = Application.targetFrameRate;
                Application.targetFrameRate = 60;
                EditorApplication.EnterPlaymode();
                return 0;
            });
            var t0 = DateTime.Now;
            while (!OnMain(() => EditorApplication.isPlaying && Time.frameCount > 3))
            {
                if ((DateTime.Now - t0).TotalSeconds > 30) throw new Exception("play mode did not start in 30 s");
                Thread.Sleep(50);
            }
            OnMain(() => { _hero = (GameObject.Find("player") ?? GameObject.Find("Player"))?.transform ?? _hero; LocalTools.PlayInput.Begin(); return 0; });
        }

        static void ExitPlay()
        {
            try
            {
                OnMain(() => { LocalTools.PlayInput?.End(); if (EditorApplication.isPlaying) EditorApplication.ExitPlaymode(); return 0; });
                var t0 = DateTime.Now;
                while (OnMain(() => EditorApplication.isPlayingOrWillChangePlaymode) && (DateTime.Now - t0).TotalSeconds < 30) Thread.Sleep(50);
            }
            finally
            {
                OnMain(() => { EditorSettings.enterPlayModeOptionsEnabled = _savedPlay.on; EditorSettings.enterPlayModeOptions = _savedPlay.opts; Application.targetFrameRate = _savedFps; return 0; });
            }
        }

        static float GameTime() => OnMain(() => Time.time);

        /// <summary>Wait for this much game time (capped at 6x in wall time so a paused game cannot hang the run).</summary>
        static void HoldGame(float seconds)
        {
            var t0 = GameTime(); var w0 = DateTime.Now;
            while (GameTime() - t0 < seconds && (DateTime.Now - w0).TotalSeconds < seconds * 6 + 2) Thread.Sleep(15);
        }

        static void NextFrame()
        {
            var f = OnMain(() => Time.frameCount); var w0 = DateTime.Now;
            while (OnMain(() => Time.frameCount) == f && (DateTime.Now - w0).TotalSeconds < 2) Thread.Sleep(5);
        }

        static Vector3 HeroPos() => OnMain(() => _hero != null ? _hero.position : Vector3.zero);

        struct Basis { public Vector3 Up, Right, Fwd; }
        static Basis Cam() => OnMain(() =>
        {
            var c = Camera.main.transform;
            var f = c.forward; f.y = 0; f = f.sqrMagnitude > 1e-6f ? f.normalized : Vector3.forward;
            var r = c.right; r.y = 0; r = r.sqrMagnitude > 1e-6f ? r.normalized : Vector3.right;
            return new Basis { Up = f, Right = r, Fwd = c.forward };
        });

        static void Settle()
        {
            HoldGame(0.15f);
            var last = HeroPos(); var lf = Cam().Fwd;
            for (int i = 0; i < 20; i++)
            {
                HoldGame(0.08f);
                var now = HeroPos(); var nf = Cam().Fwd;
                if ((now - last).magnitude < 0.02f && (nf - lf).magnitude < 0.003f) break;
                last = now; lf = nf;
            }
        }

        static string R2(float x) => x.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture);
        static Vector3 Flat(Vector3 v) { v.y = 0; return v; }

        const string HintSign = "Move relative to the camera: forward = Camera.main.transform.forward with y = 0, right = its right with y = 0; " +
                                "move = forward * input.y + right * input.x. In Unity Vector3.Cross(Vector3.up, forward) is RIGHT and " +
                                "Cross(forward, Vector3.up) is LEFT (guide player-controls).";
        const string HintPad = "Read Gamepad.current.leftStick.ReadValue(): x > 0 is right, y > 0 is stick up (forward).";

        static void Move(string name, Action start, Action stop, Func<Basis, Vector3> dir, string text, string label, string hint,
                         List<string> report, List<string> problems)
        {
            Settle();
            var b = Cam(); var p0 = HeroPos();
            start(); HoldGame(0.25f);
            var early = Flat(HeroPos() - p0);
            HoldGame(0.4f); stop();
            var all = Flat(HeroPos() - p0);
            var d = early.magnitude > 0.1f ? early : all;
            bool ok = all.magnitude > 0.25f && Vector3.Dot(d, dir(b)) > 0.6f * d.magnitude;
            var what = all.magnitude <= 0.25f ? "did not move" : $"moved {R2(Vector3.Dot(d, b.Up))} m up the screen and {R2(Vector3.Dot(d, b.Right))} m right";
            report.Add($"{(ok ? "PASS" : "FAIL")} {label}: {what}");
            if (!ok) problems.Add($"{label}: expected the player to move {text}, but it {what}. {hint}");
        }

        static (float right, float up) LookOnce(Action start, Action stop, bool mouse)
        {
            Settle();
            var b0 = Cam();
            start();
            if (!mouse) { HoldGame(0.5f); stop(); }
            HoldGame(0.1f);
            var f1 = Cam().Fwd;
            return (Vector3.Dot(Flat(f1).normalized, b0.Right), f1.y - b0.Fwd.y);
        }

        static void MouseMove(float dx, float dy)
        {
            for (int i = 0; i < 12; i++) { OnMain(() => { LocalTools.PlayInput.MouseDelta(new Vector2(dx / 12f, dy / 12f), true); return 0; }); NextFrame(); }
            OnMain(() => { LocalTools.PlayInput.MouseDelta(Vector2.zero, false); return 0; });
        }

        static void Look(string label, Action plus, Action plusStop, Action minus, Action minusStop, bool mouse, bool isRight,
                         List<string> report, List<string> problems)
        {
            var a = LookOnce(plus, plusStop, mouse);
            var b = LookOnce(minus, minusStop, mouse);
            float Opp(float p, float q, float min) => Math.Sign(p) != Math.Sign(q) && Math.Abs(p) > min && Math.Abs(q) > min ? (p - q) / 2 : 0;
            string want, got; bool ok;
            if (isRight)
            {
                var t = Opp(a.right, b.right, 0.015f);
                want = "turn the view right"; ok = t > 0.03f; got = Math.Abs(t) < 0.03f ? "did not turn" : t > 0 ? "turned right" : "turned LEFT";
            }
            else
            {
                var u = Opp(a.up, b.up, 0.01f);
                want = "look up"; ok = u > 0.02f; got = Math.Abs(u) < 0.02f ? "did not tilt" : u > 0 ? "looked up" : "looked DOWN";
            }
            report.Add($"{(ok ? "PASS" : "FAIL")} {label}: {got}");
            if (!ok) problems.Add($"{label}: expected the camera to {want}, but it {got}. " +
                                  (got.StartsWith("did not") ? (mouse ? "Read Mouse.current.delta.ReadValue() for mouse look." : "Read Gamepad.current.rightStick.ReadValue() for stick look.")
                                                             : "The sign is flipped: mouse/stick x > 0 must turn right, y > 0 must look up."));
        }

        static void Jump(string label, Action start, Action stop, List<string> report, List<string> problems)
        {
            Settle();
            var y0 = HeroPos().y; var top = y0; int samples = 0;
            start();
            var t0 = GameTime(); var w0 = DateTime.Now;
            while (GameTime() - t0 < 0.45f && (DateTime.Now - w0).TotalSeconds < 5) { top = Math.Max(top, HeroPos().y); samples++; Thread.Sleep(10); }
            _jumpDebug = $"y0 {R2(y0)}, top {R2(top)}, {samples} samples, {R2(GameTime() - t0)} s";
            stop(); HoldGame(0.6f);
            bool ok = top - y0 > 0.2f;
            report.Add($"{(ok ? "PASS" : "FAIL")} {label}: {(ok ? "rose " + R2(top - y0) + " m" : "did not leave the ground (" + _jumpDebug + ")")}");
            if (!ok) problems.Add($"{label}: expected a jump, but the player {(top - y0 > 0.02f ? "only rose " + R2(top - y0) + " m" : "did not leave the ground")}. " +
                                  "Jump on Keyboard.current.spaceKey.wasPressedThisFrame or Gamepad.current.buttonSouth.wasPressedThisFrame.");
        }

        static string _jumpDebug = "";
        static void K(params string[] keys) => OnMain(() => { LocalTools.PlayInput.Keys(keys); return 0; });
        static void Stick(float lx, float ly, float rx = 0, float ry = 0, params int[] buttons) =>
            OnMain(() => { LocalTools.PlayInput.Pad(new Vector2(lx, ly), new Vector2(rx, ry), buttons); return 0; });

        static LocalTools.Result Controls(string mode)
        {
            var report = new List<string>(); var problems = new List<string>();
            Func<Basis, Vector3> up = b => b.Up, down = b => -b.Up, right = b => b.Right, left = b => -b.Right;
            var steps = new Dictionary<string, Action>
            {
                ["forward"] = () => Move("forward", () => K("w"), () => K(), up, "up the screen (away from the camera)", "W", HintSign, report, problems),
                ["back"] = () => Move("back", () => K("s"), () => K(), down, "down the screen (toward the camera)", "S", HintSign, report, problems),
                ["left"] = () => Move("left", () => K("a"), () => K(), left, "left on screen", "A", HintSign, report, problems),
                ["right"] = () => Move("right", () => K("d"), () => K(), right, "right on screen", "D", HintSign, report, problems),
                ["stick_forward"] = () => Move("stick_forward", () => Stick(0, 1), () => Stick(0, 0), up, "up the screen", "Left stick up", HintPad, report, problems),
                ["stick_right"] = () => Move("stick_right", () => Stick(1, 0), () => Stick(0, 0), right, "right on screen", "Left stick right", HintPad, report, problems),
                ["look_right"] = () => Look("Mouse right", () => MouseMove(160, 0), () => { }, () => MouseMove(-160, 0), () => { }, true, true, report, problems),
                ["look_up"] = () => Look("Mouse up", () => MouseMove(0, 120), () => { }, () => MouseMove(0, -120), () => { }, true, false, report, problems),
                ["stick_look_right"] = () => Look("Right stick right", () => Stick(0, 0, 1, 0), () => Stick(0, 0), () => Stick(0, 0, -1, 0), () => Stick(0, 0), false, true, report, problems),
                ["stick_look_up"] = () => Look("Right stick up", () => Stick(0, 0, 0, 1), () => Stick(0, 0), () => Stick(0, 0, 0, -1), () => Stick(0, 0), false, false, report, problems),
                ["jump"] = () => Jump("Space", () => K("space"), () => K(), report, problems),
                ["pad_jump"] = () => Jump("Gamepad A", () => Stick(0, 0, 0, 0, 0), () => Stick(0, 0), report, problems),
            };
            var plan = mode.StartsWith("top") || mode.StartsWith("iso") ? new[] { "forward", "back", "left", "right", "stick_forward", "stick_right" }
                     : mode.StartsWith("side") ? new[] { "left", "right", "jump", "stick_right", "pad_jump" }
                     : new[] { "forward", "back", "left", "right", "look_right", "look_up", "jump", "stick_forward", "stick_right", "stick_look_right", "stick_look_up" };
            foreach (var s in plan) steps[s]();
            var shot = OnMain(() => LocalTools.Call("look", new Dictionary<string, object> { ["view"] = "game" }));
            var passed = report.Count(r => r.StartsWith("PASS"));
            LastRun.PlayChecks.Add($"controls {mode}: {passed}/{report.Count}");
            var text = $"Controls check ({mode}): {passed} of {report.Count} passed.\n" + string.Join("\n", report) +
                       (problems.Count > 0 ? "\n\nFix these, then run play controls again:\n- " + string.Join("\n- ", problems) : "\nAll controls work.") +
                       (_oldInputNote != null ? "\n" + _oldInputNote : "") + "\nLast frame attached.";
            return new LocalTools.Result
            {
                Ok = problems.Count == 0, Text = text,
                Summary = problems.Count == 0 ? $"Controls check: all {report.Count} passed" : $"Controls check: {problems.Count} of {report.Count} wrong",
                ImageDataUri = shot.ImageDataUri, ImagePath = shot.ImagePath,
            };
        }

        static double Num(Dictionary<string, object> d, string k, double def) =>
            d.TryGetValue(k, out var o) && o != null && double.TryParse(o.ToString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var v) ? v : def;

        static LocalTools.Result Playtest(Dictionary<string, object> a)
        {
            var steps = (a.TryGetValue("steps", out var s) ? s as List<object> : null)?.OfType<Dictionary<string, object>>().Take(8).ToList()
                        ?? new List<Dictionary<string, object>>();
            if (steps.Count == 0) return PFail("playtest needs steps, e.g. [{\"keys\":[\"w\"],\"seconds\":1},{\"look\":[200,0]}]", "Play test: no steps");
            var lines = new List<string>();
            var frames = new List<Texture2D>();
            var p0 = HeroPos();
            for (int i = 0; i < steps.Count; i++)
            {
                var st = steps[i];
                var secs = (float)Math.Min(5, Num(st, "seconds", 0.5));
                string what;
                if (st.TryGetValue("keys", out var ko) && ko is List<object> kl)
                {
                    var keys = kl.Select(x => x?.ToString() ?? "").ToArray();
                    var bad = OnMain(() => LocalTools.PlayInput.Keys(keys));
                    HoldGame(secs); K();
                    what = $"held {string.Join(" + ", keys)} for {secs:0.##} s" + (bad != null ? $" ({bad})" : "");
                }
                else if (st.TryGetValue("stick", out var so) && so is List<object> sl && sl.Count >= 2)
                {
                    float x = Convert.ToSingle(sl[0]), y = Convert.ToSingle(sl[1]);
                    Stick(x, y); HoldGame(secs); Stick(0, 0);
                    what = $"left stick ({x:0.#}, {y:0.#}) for {secs:0.##} s";
                }
                else if (st.TryGetValue("look", out var lo) && lo is List<object> ll && ll.Count >= 2)
                {
                    float dx = Convert.ToSingle(ll[0]), dy = Convert.ToSingle(ll[1]);
                    MouseMove(dx, dy);
                    what = $"moved the mouse ({dx:0}, {dy:0})";
                }
                else { HoldGame((float)Math.Min(5, Num(st, "wait", secs))); what = "waited"; }
                HoldGame(0.1f);
                var pos = HeroPos();
                lines.Add($"{i + 1}. {what}: player at ({R2(pos.x)}, {R2(pos.y)}, {R2(pos.z)}), moved {R2((pos - p0).magnitude)} m" +
                          (Json.GetStr(st, "note", null) is string n ? $" (you expected: {n})" : ""));
                p0 = pos;
                frames.Add(OnMain(() => LocalTools.RenderCam(Camera.main, 320, 180)));
            }
            var shot = OnMain(() =>
            {
                int cols = Math.Min(4, frames.Count), rows = (frames.Count + 3) / 4;
                var sheet = new Texture2D(320 * cols, 180 * rows, TextureFormat.RGB24, false);
                for (int i = 0; i < frames.Count; i++)
                {
                    sheet.SetPixels(320 * (i % 4), 180 * (rows - 1 - i / 4), 320, 180, frames[i].GetPixels());
                    Object.DestroyImmediate(frames[i]);
                }
                sheet.Apply();
                var jpg = sheet.EncodeToJPG(80); Object.DestroyImmediate(sheet);
                return LocalTools.Image("", "", jpg, $"playtest_{DateTime.Now:HHmmss}.jpg");
            });
            var console = OnMain(() => ClaudeBridge.ReadConsole("error", 5, false));
            LastRun.PlayChecks.Add($"playtest: {steps.Count} moves");
            return new LocalTools.Result
            {
                Ok = true,
                Text = "Played " + steps.Count + " moves (picture strip attached, left to right, one frame after each move):\n" +
                       string.Join("\n", lines) + "\nConsole: " + console + (_oldInputNote != null ? "\n" + _oldInputNote : ""),
                Summary = $"Played the game ({steps.Count} moves)",
                ImageDataUri = shot.ImageDataUri, ImagePath = shot.ImagePath,
            };
        }
    }
}
