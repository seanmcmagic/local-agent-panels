// LocalAgent.Checks.cs — end-of-run checks (frame the camera, look check) and the "waiting for the GPU" note.
//
// Look check: the same idea as the Blender panel's (blender/addon_local/mcp_panel_local/agent.py look_check):
// when the model says it is done, show it the finished Game view in a separate request and ask whether it looks
// like what was asked, as JSON. Two-look rule: a "no" counts only if a second look from another angle (the scene
// overview) also says no; then the problems go back to the model to fix, at most twice per request.
// GPU note: shared/agent-core first-run.mjs gpuLock(): the lock file named by AGENT_GPU_LOCK or providers.local.json
// "gpu_lock" holds "<holder> <since>"; when another job has it, the chat says so (text: prompts.json gpu_wait).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;

namespace ClaudePanel
{
    public static partial class LocalAgent
    {
        public static bool LookCheckOn
        {
            get => EditorPrefs.GetBool("ClaudePanel.Local.LookCheck", true);
            set => EditorPrefs.SetBool("ClaudePanel.Local.LookCheck", value);
        }
        static volatile bool _lookCheckOn = true;   // read on the agent thread; copied from EditorPrefs at Send
        /// <summary>Tests only: force the look check on or off without touching the user's setting.</summary>
        public static bool? LookCheckForce;

        const string LookPrompt =
            "The user asked for: \"{0}\". The image is the finished Unity scene through {1}. Judge whether it looks like " +
            "what was asked, not the render quality. Look for parts that float, are sunk into the ground, sit in the wrong " +
            "place, are missing or upside-down, a subject that is tiny, cut off or hidden, a scene that is nearly black, or " +
            "pink/magenta surfaces. Small style differences are fine; say false only for problems a player would notice. " +
            "Reply with only JSON: {{\"looks_like\": true or false, \"wrong\": [\"short, specific problem\", ...]}}";

        static (bool? ok, List<string> wrong) ParseLook(string text)
        {
            text = Regex.Replace(text ?? "", "<think>.*?</think>", "", RegexOptions.Singleline);
            foreach (Match m in Regex.Matches(text, "\\{[^{}]*\"looks_like\"[^{}]*\\}", RegexOptions.Singleline).Cast<Match>().Reverse())
            {
                try
                {
                    if (!(Json.Parse(m.Value) is Dictionary<string, object> d)) continue;
                    var wrong = (d.TryGetValue("wrong", out var w) && w is List<object> wl ? wl : new List<object>())
                        .Select(x => ClaudeBridge.Trim(x?.ToString() ?? "", 200)).Where(x => x.Trim().Length > 0).Take(5).ToList();
                    return (d.TryGetValue("looks_like", out var l) && l is bool b ? b : (bool?)null, wrong);
                }
                catch { /* next match */ }
            }
            return (text.ToLowerInvariant().Contains("\"looks_like\": false") ? false : (bool?)null, new List<string>());
        }

        /// <summary>One look: a separate request with only the image. Agent thread.</summary>
        static (bool? ok, List<string> wrong, string path) LookOnce(string request, string view)
        {
            var shot = OnMain(() => LocalTools.Call("look", new Dictionary<string, object> { ["view"] = view }), 60000);
            if (shot.ImageDataUri == null) throw new Exception(shot.Text);
            var body = new Dictionary<string, object>
            {
                ["model"] = string.IsNullOrEmpty(Model) ? "local" : Model,
                ["temperature"] = 0.1, ["max_tokens"] = 600,
                ["chat_template_kwargs"] = new Dictionary<string, object> { ["enable_thinking"] = false },
                ["messages"] = new List<object>
                {
                    new Dictionary<string, object>
                    {
                        ["role"] = "user",
                        ["content"] = new List<object>
                        {
                            new Dictionary<string, object> { ["type"] = "text", ["text"] = string.Format(LookPrompt, ClaudeBridge.Trim(request, 300), view == "game" ? "the game camera" : "an overview camera") },
                            new Dictionary<string, object> { ["type"] = "image_url", ["image_url"] = new Dictionary<string, object> { ["url"] = shot.ImageDataUri } },
                        },
                    },
                },
            };
            var resp = Api("/chat/completions", body, 180);
            var m = ((resp["choices"] as List<object>)?[0] as Dictionary<string, object>)?["message"] as Dictionary<string, object>;
            var (ok, wrong) = ParseLook(Json.GetStr(m, "content", ""));
            return (ok, wrong, shot.ImagePath);
        }

        /// <summary>When the model says it is done: frame the camera, then the look check. True = problems were sent
        /// back and the run goes on. Agent thread.</summary>
        static bool FinishChecks(ref int tries)
        {
            if (tries == 0)
                try
                {
                    var note = OnMain(() => LocalTools.AutoFrame(), 30000);
                    if (note != null) { LastRun.AutoFrame = note; Log("info", note); }
                }
                catch (Exception e) { Log("info", "camera check skipped: " + ClaudeBridge.Trim(e.Message, 120)); }
            if (!_lookCheckOn || tries >= 2) return false;
            var request = _requests.LastOrDefault() ?? "";
            try
            {
                var hasCam = OnMain(() => Camera.main != null);
                var first = LookOnce(request, hasCam ? "game" : "scene");
                LastLookPath = first.path ?? LastLookPath;
                var verdict = first;
                if (first.ok == false)
                {
                    var second = LookOnce(request, "scene");   // another angle: the overview
                    if (second.ok == false) verdict = (false, second.wrong.Concat(first.wrong).Distinct().Take(5).ToList(), second.path);
                    else
                    {
                        LastRun.LookChecks.Add("disagreement: " + string.Join("; ", first.wrong));
                        Log("info", "Look check: the first look found a problem, a second look from another angle did not; not counted.");
                        return false;
                    }
                }
                LastRun.LookChecks.Add(verdict.ok == false ? "wrong: " + string.Join("; ", verdict.wrong) : verdict.ok == true ? "looks right" : "no clear answer");
                if (verdict.ok != false)
                {
                    Log("tool", verdict.ok == true ? "Look check: looks like what was asked" : "Look check: no clear answer", "look");
                    return false;
                }
                tries++;
                var problems = verdict.wrong.Count > 0 ? verdict.wrong : new List<string> { "it does not look like what was asked" };
                Log("error", $"Look check: {problems.Count} to fix, sent back to the model", "look");
                lock (_lock)
                    _msgs.Add(Msg("user", "Look check before you finish (two looks at the result agree):\n- " + string.Join("\n- ", problems) +
                                          "\nFix these, look again, then finish."));
                return true;
            }
            catch (Exception e)   // a model without vision, a busy server: never block the finish on this
            {
                LastRun.LookChecks.Add("skipped: " + ClaudeBridge.Trim(e.Message, 120));
                return false;
            }
        }

        // ---------------------------------------------------------------- GPU lock note

        /// <summary>Who holds this PC's shared GPU lock: (configured, held, holder, since).</summary>
        public static (bool configured, bool held, string holder, string since) GpuLock()
        {
            string file = Environment.GetEnvironmentVariable("AGENT_GPU_LOCK");
            if (string.IsNullOrEmpty(file))
            {
                var src = AgentCore.TextSource;   // the prompts.json in use: providers.local.json sits beside it
                var dir = src != null && File.Exists(src) ? Path.GetDirectoryName(src) : null;
                var local = dir != null ? Path.Combine(dir, "providers.local.json") : null;
                if (local != null && File.Exists(local))
                    try { file = Json.GetStr(Json.Parse(File.ReadAllText(local)) as Dictionary<string, object>, "gpu_lock", null); } catch { }
            }
            if (string.IsNullOrEmpty(file)) return (false, false, null, null);
            string line;
            try { line = File.Exists(file) ? (File.ReadAllText(file).Trim().Split('\n').FirstOrDefault() ?? "").Trim() : ""; }
            catch { return (true, false, null, null); }
            if (line.Length == 0) return (true, false, null, null);
            var sp = line.IndexOf(' ');
            return (true, true, sp < 0 ? line : line.Substring(0, sp), sp < 0 ? "?" : line.Substring(sp + 1));
        }

        static bool _gpuNoted;

        /// <summary>Agent thread, before a model request: say once per run that another job has the GPU.</summary>
        static void GpuNote()
        {
            if (_gpuNoted || IsCloud) return;
            var g = GpuLock();
            if (!g.held) return;
            // Our own test harness takes the lock for the panel's model ("qwen-unity-..."): that is not another job.
            var own = Environment.GetEnvironmentVariable("AGENT_GPU_LOCK_SELF");
            if (!string.IsNullOrEmpty(own) && g.holder == own) return;
            _gpuNoted = true;
            LastRun.GpuWait = g.holder + " " + g.since;
            Log("info", AgentCore.T("gpu_wait", ("holder", g.holder), ("since", g.since)));
        }
    }
}
