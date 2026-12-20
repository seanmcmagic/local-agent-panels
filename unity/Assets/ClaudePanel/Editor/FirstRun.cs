// FirstRun.cs — the first-run "Connect a model" setup, C# twin of shared/agent-core/first_run.py and first-run.mjs.
//
// Same flow and words in every panel: the saved server doesn't answer -> try LM Studio 1234, Ollama 11434, llama.cpp
// 8080 (shared/agent-core/providers.json, detect_order) and switch to the first that lists a model; none -> the
// "Connect a model" screen with "Try it without a model" (the scripted demo model in demo-scripts.json, no AI).
// Files are read from shared/agent-core when the repo is next to this package, else from the copies bundled in
// AgentCore/ (providers.local.json, your own servers, is optional and never shipped).
// No UnityEditor calls here, so any thread may use it; LocalAgent.FirstRun.cs and the window hook it in.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Runtime.CompilerServices;
using System.Text;
using System.Threading;

namespace ClaudePanel
{
    public static class FirstRun
    {
        public class Preset { public string Id, Name, Base, Note; }
        public class Tier { public int MinGb, MaxGb; public string Label, Model, LmStudio, Ollama, Tested, Why, Also; }
        public class App { public string Id, Name, Url, Start, Context; }

        public static List<Preset> Presets = new List<Preset>();
        public static List<string> DetectOrder = new List<string>();
        public static List<Tier> Tiers = new List<Tier>();
        public static List<App> Apps = new List<App>();
        public static string TestPc = "";
        public static bool HasLocal;
        static Dictionary<string, object> _demo;
        static string _dir;

        // State the window draws (written from the check thread, read on the main thread).
        public static volatile bool Setup, Detecting, Retry, DetectedOnce, RetryFailed;
        public static volatile string Found = "";
        public static string GpuName;
        public static int GpuGb = -1;   // -1 = not read yet, 0 = unknown
        public static Tier MyTier;

        static string[] Dirs(string here)
        {
            var dir = Path.GetDirectoryName(here) ?? "";
            return new[]
            {
                Environment.GetEnvironmentVariable("CMCP_AGENT_CORE"),
                Path.GetFullPath(Path.Combine(dir, "..", "..", "..", "..", "shared", "agent-core")),   // repo layout
                Path.Combine(dir, "AgentCore"),                                                       // bundled copies
            }.Where(d => !string.IsNullOrEmpty(d)).ToArray();
        }

        static Dictionary<string, object> Read(string name)
        {
            var f = Path.Combine(_dir ?? "", name);
            try { return File.Exists(f) ? Json.Parse(File.ReadAllText(f)) as Dictionary<string, object> : null; }
            catch { return null; }
        }

        static List<Dictionary<string, object>> Objs(Dictionary<string, object> d, string k) =>
            d != null && d.TryGetValue(k, out var v) && v is List<object> l ? l.OfType<Dictionary<string, object>>().ToList() : new List<Dictionary<string, object>>();

        static Preset P(Dictionary<string, object> o) => new Preset
            { Id = Json.GetStr(o, "id", ""), Name = Json.GetStr(o, "name", ""), Base = Json.GetStr(o, "base", ""), Note = Json.GetStr(o, "note", "") };

        public static void Load([CallerFilePath] string here = "")
        {
            _dir = Dirs(here).FirstOrDefault(d => File.Exists(Path.Combine(d, "providers.json")));
            var d = Read("providers.json");
            var local = Objs(Read("providers.local.json"), "presets").Select(P).ToList();
            var ids = new HashSet<string>(local.Select(p => p.Id));
            Presets = local.Concat(Objs(d, "presets").Select(P).Where(p => !ids.Contains(p.Id))).ToList();
            var order = d != null && d.TryGetValue("detect_order", out var o) && o is List<object> ol ? ol.Select(x => x?.ToString()).ToList() : new List<string>();
            DetectOrder = local.Select(p => p.Id).Concat(order.Where(i => !ids.Contains(i))).ToList();
            HasLocal = local.Count > 0;
            TestPc = Json.GetStr(d ?? new Dictionary<string, object>(), "test_pc", "");
            Tiers = Objs(d, "tiers").Select(t => new Tier
            {
                MinGb = Json.GetInt(t, "min_gb", 0), MaxGb = Json.GetInt(t, "max_gb", 999), Label = Json.GetStr(t, "label", ""),
                Model = Json.GetStr(t, "model", ""), LmStudio = Json.GetStr(t, "lmstudio", ""), Ollama = Json.GetStr(t, "ollama", ""),
                Tested = Json.GetStr(t, "tested", ""), Why = Json.GetStr(t, "why", ""), Also = Json.GetStr(t, "also", ""),
            }).ToList();
            Apps = Objs(d, "apps").Select(a => new App
            {
                Id = Json.GetStr(a, "id", ""), Name = Json.GetStr(a, "name", ""), Url = Json.GetStr(a, "url", ""),
                Start = Json.GetStr(a, "start", ""), Context = Json.GetStr(a, "context", ""),
            }).ToList();
            _demo = Read("demo-scripts.json");
        }

        public static bool Loaded => _dir != null;

        // ------------------------------------------------------------------ detect

        static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromSeconds(3) };

        /// <summary>Model ids a server lists, or null when it does not answer.</summary>
        public static List<string> ListModels(string b)
        {
            try
            {
                var text = Http.GetStringAsync(b.TrimEnd('/') + "/models").GetAwaiter().GetResult();
                return Json.Parse(text) is Dictionary<string, object> d && d.TryGetValue("data", out var v) && v is List<object> l
                    ? l.OfType<Dictionary<string, object>>().Select(m => Json.GetStr(m, "id", "")).Where(s => s.Length > 0).ToList()
                    : null;
            }
            catch { return null; }
        }

        /// <summary>The first server (saved first, then detect_order) that lists a model. MCP_DETECT (comma-separated
        /// /v1 URLs, may be empty) replaces the list, for tests and recordings.</summary>
        public static (Preset preset, string model) FindServer(string saved)
        {
            var env = Environment.GetEnvironmentVariable("MCP_DETECT");
            List<Preset> cands;
            if (env != null)
                cands = env.Split(',').Select(s => s.Trim()).Where(s => s.Length > 0)
                    .Select(b => Presets.FirstOrDefault(p => p.Base.TrimEnd('/') == b.TrimEnd('/')) ?? new Preset { Id = "custom", Name = b, Base = b }).ToList();
            else
            {
                cands = new List<Preset>();
                if (!string.IsNullOrEmpty(saved)) cands.Add(new Preset { Id = "saved", Name = "your saved server", Base = saved });
                cands.AddRange(DetectOrder.Select(i => Presets.FirstOrDefault(p => p.Id == i)).Where(p => p != null));
            }
            var seen = new HashSet<string>();
            foreach (var p in cands)
            {
                var b = p.Base.TrimEnd('/');
                if (!seen.Add(b)) continue;
                var models = ListModels(b);
                if (models != null && models.Count > 0) return (p, models[0]);
            }
            return (null, null);
        }

        /// <summary>First NVIDIA card's name and memory (GB) through nvidia-smi; (null, 0) when there is none.</summary>
        public static (string name, int gb) Gpu()
        {
            try
            {
                var psi = new ProcessStartInfo("nvidia-smi", "--query-gpu=name,memory.total --format=csv,noheader,nounits")
                    { UseShellExecute = false, RedirectStandardOutput = true, CreateNoWindow = true };
                using (var p = Process.Start(psi))
                {
                    var line = p.StandardOutput.ReadLine() ?? "";
                    p.WaitForExit(5000);
                    var parts = line.Split(',');
                    if (parts.Length >= 2 && int.TryParse(parts[1].Trim(), out var mib)) return (parts[0].Trim(), (int)Math.Round(mib / 1024.0));
                }
            }
            catch { /* no NVIDIA driver, or another vendor */ }
            return (null, 0);
        }

        public static Tier TierFor(int gb) => gb <= 0 ? null : Tiers.FirstOrDefault(t => t.MinGb <= gb && gb <= t.MaxGb);

        /// <summary>Background: read the GPU once, then look for a server. Returns the preset + model it found, or
        /// sets Setup when none answers.</summary>
        public static (Preset preset, string model) Detect(string saved)
        {
            if (GpuGb < 0) { var g = Gpu(); GpuName = g.name; GpuGb = g.gb; MyTier = TierFor(g.gb); }
            var (p, m) = FindServer(saved);
            if (p != null && p.Base.TrimEnd('/') != (saved ?? "").TrimEnd('/'))
                Found = AgentCore.T("firstrun_found", ("name", string.IsNullOrEmpty(p.Name) ? p.Base : p.Name), ("model", m));
            else if (p == null) Setup = true;
            return (p, m);
        }

        // -------------------------------------------------------------- demo model

        public static string DemoRequest => _demo != null ? Json.GetStr(_demo, "request", "Build a table with a mug on it.") : "Build a table with a mug on it.";
        public static string DemoModelId => _demo != null ? Json.GetStr(_demo, "model_id", "demo-scripted") : "demo-scripted";

        /// <summary>The scripted demo's next message for a chat request (the same rules as first-run.mjs demoReply).</summary>
        public static Dictionary<string, object> DemoReply(string app, Dictionary<string, object> body)
        {
            var script = _demo != null && _demo.TryGetValue(app, out var s) ? s as Dictionary<string, object> : null;
            var steps = script != null && script.TryGetValue("steps", out var st) && st is List<object> sl ? sl : new List<object>();
            var msgs = body != null && body.TryGetValue("messages", out var mo) && mo is List<object> ml ? ml.OfType<Dictionary<string, object>>().ToList() : new List<Dictionary<string, object>>();
            var last = msgs.Count > 0 ? Json.GetStr(msgs[msgs.Count - 1], "content", "") ?? "" : "";
            if (last.StartsWith("Do not use tools. Suggest"))
                return new Dictionary<string, object> { ["role"] = "assistant", ["content"] = Json.Write(script != null && script.TryGetValue("followups", out var f) ? f : new List<object>()) };
            var hasTools = body != null && body.TryGetValue("tools", out var tl) && tl is List<object> tll && tll.Count > 0;
            if (Json.GetStr(body ?? new Dictionary<string, object>(), "tool_choice", "") == "none" || !hasTools)
                return new Dictionary<string, object> { ["role"] = "assistant", ["content"] = "# Goal: scripted demo\n- [x] demo" };
            bool Calls(Dictionary<string, object> m) => m.TryGetValue("tool_calls", out var tc) && tc is List<object> tcl && tcl.Count > 0;
            int lastFinal = -1;
            for (int i = 0; i < msgs.Count; i++) if (Json.GetStr(msgs[i], "role", "") == "assistant" && !Calls(msgs[i])) lastFinal = i;
            int n = msgs.Skip(lastFinal + 1).Count(m => Json.GetStr(m, "role", "") == "assistant" && Calls(m));
            if (n < steps.Count && steps[n] is List<object> step && step.Count >= 2)
                return new Dictionary<string, object>
                {
                    ["role"] = "assistant", ["content"] = "",
                    ["tool_calls"] = new List<object> { new Dictionary<string, object>
                    {
                        ["id"] = "demo" + n, ["type"] = "function",
                        ["function"] = new Dictionary<string, object> { ["name"] = step[0]?.ToString(), ["arguments"] = Json.Write(step[1]) },
                    } },
                };
            return new Dictionary<string, object> { ["role"] = "assistant", ["content"] = Json.GetStr(script ?? new Dictionary<string, object>(), "reply", "") };
        }

        /// <summary>The scripted demo model as an OpenAI-compatible server on 127.0.0.1 (a free port, or the one given).</summary>
        public class DemoServer
        {
            readonly string _app;
            HttpListener _l;
            public string ModelId;
            public string Base { get; private set; }

            public DemoServer(string app) { _app = app; ModelId = DemoModelId; }

            public string Start(int port = 0)
            {
                if (_l != null) return Base;
                if (port == 0) { var t = new TcpListener(IPAddress.Loopback, 0); t.Start(); port = ((IPEndPoint)t.LocalEndpoint).Port; t.Stop(); }
                _l = new HttpListener();
                _l.Prefixes.Add($"http://127.0.0.1:{port}/");
                _l.Start();
                Base = $"http://127.0.0.1:{port}/v1";
                new Thread(Serve) { IsBackground = true, Name = "MCP demo model" }.Start();
                return Base;
            }

            void Serve()
            {
                while (_l != null && _l.IsListening)
                {
                    HttpListenerContext c;
                    try { c = _l.GetContext(); } catch { return; }
                    try
                    {
                        string body;
                        using (var r = new StreamReader(c.Request.InputStream, Encoding.UTF8)) body = r.ReadToEnd();
                        var path = c.Request.Url.AbsolutePath;
                        object reply;
                        if (path.StartsWith("/v1/models"))
                            reply = new Dictionary<string, object> { ["data"] = new List<object> { new Dictionary<string, object> { ["id"] = ModelId, ["max_model_len"] = 32768 } } };
                        else if (path.StartsWith("/v1/chat/completions"))
                        {
                            var msg = DemoReply(_app, Json.Parse(body) as Dictionary<string, object>);
                            reply = new Dictionary<string, object>
                            {
                                ["model"] = ModelId,
                                ["choices"] = new List<object> { new Dictionary<string, object> { ["index"] = 0, ["message"] = msg, ["finish_reason"] = msg.ContainsKey("tool_calls") ? "tool_calls" : "stop" } },
                                ["usage"] = new Dictionary<string, object> { ["prompt_tokens"] = 1800, ["completion_tokens"] = 60 },
                            };
                        }
                        else reply = new Dictionary<string, object> { ["default_generation_settings"] = new Dictionary<string, object> { ["n_ctx"] = 32768 } };
                        var bytes = Encoding.UTF8.GetBytes(Json.Write(reply));
                        c.Response.ContentType = "application/json";
                        c.Response.ContentLength64 = bytes.Length;
                        c.Response.OutputStream.Write(bytes, 0, bytes.Length);
                    }
                    catch { c.Response.StatusCode = 500; }
                    finally { try { c.Response.Close(); } catch { } }
                }
            }

            public void Stop() { try { _l?.Stop(); _l?.Close(); } catch { } _l = null; }
        }
    }
}
