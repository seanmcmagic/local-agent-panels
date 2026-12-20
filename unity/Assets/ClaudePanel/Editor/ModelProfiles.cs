// Model profiles measured on this PC (shared/agent-core/model-profiles.json, written by the coordinating session).
// The panel's settings list them as "Tuned for this PC": speed, room left for the viewport, and the port. Picking
// one points the panel at that model's port and its context preset, as the three.js panel does. The file is
// re-read each time the settings open; machine paths (model-profiles.local.json) are never read here.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.CompilerServices;
using System.Threading;
using UnityEditor;

namespace ClaudePanel
{
    public static class ModelProfiles
    {
        public class Ctx { public string Key; public double TokS = double.NaN, ViewportFreeGb = double.NaN; }

        public class Profile
        {
            public string Id, Label, Engine, Status, Notes, DefaultPreset;
            public int Port, MaxContext;
            public double TokS = double.NaN;
            public bool Vision;
            public List<Ctx> Context = new List<Ctx>();
            public string Base => $"http://127.0.0.1:{Port}/v1";
            public bool Pending => (Status ?? "").IndexOf("pending", StringComparison.OrdinalIgnoreCase) >= 0;
            public Ctx For(string key) => Context.FirstOrDefault(c => c.Key == key);
            /// <summary>The speed worth showing: agent prompts run 8-15K tokens, so the 16K column when measured.</summary>
            public (double tok, string where) Headline()
            {
                var c = For("prompt_16k");
                if (c != null && !double.IsNaN(c.TokS)) return (c.TokS, " at 16K");
                c = For(DefaultPreset ?? "") ?? Context.FirstOrDefault();
                return (c != null && !double.IsNaN(c.TokS) ? c.TokS : TokS, "");
            }
        }

        public static List<Profile> Models { get; private set; } = new List<Profile>();
        public static string DefaultPreset { get; private set; } = AgentCore.DefaultPreset;
        public static string Source { get; private set; }
        public static string Error { get; private set; }
        /// <summary>Ports that answered /v1/models at the last check (the "running" dot).</summary>
        public static volatile HashSet<int> Live = new HashSet<int>();

        /// <summary>The picked profile, only while the server setting still points at its port.</summary>
        public static string Picked
        {
            get => EditorPrefs.GetString("ClaudePanel.Local.Profile", "");
            set => EditorPrefs.SetString("ClaudePanel.Local.Profile", value ?? "");
        }

        public static Profile Active() =>
            Models.FirstOrDefault(m => m.Id == Picked && m.Base == LocalAgent.Server.TrimEnd('/'));

        public static void Load([CallerFilePath] string here = "")
        {
            var dir = Path.GetDirectoryName(here) ?? "";
            var candidates = new[]
            {
                Environment.GetEnvironmentVariable("CMCP_AGENT_CORE") is string env && env.Length > 0 ? Path.Combine(env, "model-profiles.json") : null,
                Path.GetFullPath(Path.Combine(dir, "..", "..", "..", "..", "shared", "agent-core", "model-profiles.json")),
                // a copy of the package in another project still finds the repo in its usual place
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Documents", "local-agent-panels", "shared", "agent-core", "model-profiles.json"),   // public repo name
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Documents", "claude-agent-panels", "shared", "agent-core", "model-profiles.json"),
            };
            Error = null;
            foreach (var c in candidates)
            {
                if (c == null || !File.Exists(c)) continue;
                try
                {
                    if (!(Json.Parse(File.ReadAllText(c)) is Dictionary<string, object> d)) continue;
                    Models = Parse(d);
                    Source = c;
                    return;
                }
                catch (Exception e) { Error = "model-profiles.json: " + e.Message; }
            }
            Models = new List<Profile>();
        }

        static double Num(Dictionary<string, object> d, string k) =>
            d != null && d.TryGetValue(k, out var v) && v != null && double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture, out var n) ? n : double.NaN;

        static List<Profile> Parse(Dictionary<string, object> d)
        {
            DefaultPreset = Json.GetStr(d, "default_preset", AgentCore.DefaultPreset);
            // The shared preset sizes win over the built-in ones (Max stays "the server's whole window").
            if (d.TryGetValue("presets_tokens", out var pt) && pt is Dictionary<string, object> pd)
                for (int i = 0; i < AgentCore.Presets.Length; i++)
                {
                    if (AgentCore.Presets[i].Tokens <= 0) continue;
                    var n = Num(pd, AgentCore.Presets[i].Id);
                    if (!double.IsNaN(n) && n > 0) AgentCore.Presets[i].Tokens = (int)n;
                }
            var list = new List<Profile>();
            if (!(d.TryGetValue("models", out var mo) && mo is List<object> ms)) return list;
            foreach (var o in ms)
            {
                if (!(o is Dictionary<string, object> m)) continue;
                var p = new Profile
                {
                    Id = Json.GetStr(m, "id", ""),
                    Label = Json.GetStr(m, "label", Json.GetStr(m, "id", "model")),
                    Engine = Json.GetStr(m, "engine", ""),
                    Status = Json.GetStr(m, "status", ""),
                    Notes = Json.GetStr(m, "notes", ""),
                    DefaultPreset = Json.GetStr(m, "default_preset", null),
                    Port = Json.GetInt(m, "port", 0),
                    MaxContext = Json.GetInt(m, "max_context", 0),
                    TokS = Num(m, "tok_s"),
                    Vision = Json.GetBool(m, "vision"),
                };
                if (m.TryGetValue("context", out var co) && co is Dictionary<string, object> cd)
                    foreach (var kv in cd)
                        if (kv.Value is Dictionary<string, object> c)
                            p.Context.Add(new Ctx { Key = kv.Key, TokS = Num(c, "tok_s"), ViewportFreeGb = Num(c, "viewport_free_gb") });
                if (p.Port > 0 && p.Id.Length > 0) list.Add(p);
            }
            return list;
        }

        /// <summary>Short line under a profile's name: speed and viewport room, or "being tuned".</summary>
        public static string Meta(Profile p)
        {
            if (p.Pending) return "being tuned";
            var (tok, where) = p.Headline();
            var vp = (p.For(p.DefaultPreset ?? DefaultPreset) ?? p.Context.FirstOrDefault(c => !double.IsNaN(c.ViewportFreeGb)))?.ViewportFreeGb ?? double.NaN;
            var parts = new List<string>();
            if (!double.IsNaN(tok)) parts.Add($"{tok:0.#} tok/s{where}");
            if (!double.IsNaN(vp)) parts.Add($"{vp:0.#} GB room for the viewport");
            return string.Join(" · ", parts);
        }

        /// <summary>Context chip extra for the active profile: its measured speed at that size, if any.</summary>
        public static string PresetMeta(Profile p, string presetId)
        {
            var c = p?.For(presetId);
            if (p == null) return "";
            if (c == null) return " · not measured";
            var s = double.IsNaN(c.TokS) ? "" : $" · {c.TokS:0.#} tok/s";
            if (!double.IsNaN(c.ViewportFreeGb)) s += $" · {c.ViewportFreeGb:0.#} GB for the viewport";
            return s;
        }

        /// <summary>Point the panel at a profile: its port and its context preset.</summary>
        public static void Pick(Profile p)
        {
            Picked = p.Id;
            LocalAgent.Server = p.Base;
            LocalAgent.ContextPreset = p.DefaultPreset ?? DefaultPreset ?? LocalAgent.ContextPreset;
            LocalAgent.CheckOnline();
        }

        /// <summary>Ask each profile's port whether a model answers (short timeout, off the main thread).</summary>
        public static void CheckLive(Action done)
        {
            var ports = Models.Select(m => m.Port).Distinct().ToList();
            ThreadPool.QueueUserWorkItem(_ =>
            {
                var live = new HashSet<int>();
                foreach (var port in ports)
                    try
                    {
                        var req = (HttpWebRequest)WebRequest.Create($"http://127.0.0.1:{port}/v1/models");
                        req.Timeout = req.ReadWriteTimeout = 800;
                        req.Proxy = null;
                        using (var r = (HttpWebResponse)req.GetResponse()) if ((int)r.StatusCode < 400) live.Add(port);
                    }
                    catch { /* not running */ }
                Live = live;
                done?.Invoke();
            });
        }
    }
}
