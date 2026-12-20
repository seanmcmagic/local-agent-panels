// Viewport + build server for the ComfyUI agent panel (watch the Unity viewport, and let its agent build).
//
//   GET  /status                           {"online":true,"app":"unity","version":"...","view":"scene|game","throttled":false,...}
//   GET  /frame.jpg?w=960&view=scene|game  JPEG of the Scene view camera (default) or the Game camera
//   GET  /ops                              the build operations and their argument schemas
//   POST /op      {"op":"...","args":{}}   run one operation -> {ok, result, error?}; unknown op = 400
//   POST /look    {"view":"scene|game"}    -> {ok, image: base64 jpeg, scene: one-line summary}
//   POST /select  {"names":[...]}          select + frame in the Scene view -> {ok, image, missing:[...]}
//
// Safety: 127.0.0.1 only (Host header checked too). A request with an Origin other than ComfyUI's page
// (http://127.0.0.1:8188 / http://localhost:8188) gets 403. A POST with no Origin needs the header
// X-CMCP-Token matching the token written at start to %LOCALAPPDATA%\cmcp\unity-frame-token.txt.
// The op surface is the panel's own build tools minus run_csharp and menu_item: no code eval.
// Every scene change goes through Undo (Ctrl+Z works).
//
// Port 9886; override with env CMCP_UNITY_FRAME_PORT or EditorPrefs "ClaudePanel.FramePort".
// Work runs on the main thread via EditorApplication.update. Unity throttles that loop when the editor is in
// the background: set Preferences > General > Interaction Mode to "No Throttling" for smooth frames.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using UnityEditor;
using UnityEngine;

namespace ClaudePanel
{
    [InitializeOnLoad]
    public static class UnityFrameServer
    {
        public const int DefaultPort = 9886;
        const string PortPref = "ClaudePanel.FramePort";
        const double CacheSec = 0.15;
        const int MaxWidth = 1920, MinWidth = 160, DefaultWidth = 960;
        const int MaxBody = 1 << 20;
        // The panel's build tools, minus run_csharp (code eval) and menu_item (arbitrary editor commands).
        static readonly string[] OpNames = { "get_scene", "create_object", "modify_object", "read_console" };

        static HttpListener _listener;
        public static int Port { get; private set; }
        public static bool Running => _listener != null && _listener.IsListening;
        public static string TokenPath { get; private set; }
        static string _token;

        static string _version = "";
        static volatile bool _noGraphics;
        static long _lastTickTicks;
        static double _tickGapSec;
        static volatile string _lastView = "scene";

        class Job
        {
            public Func<object> Work; public object Result; public Exception Error;
            public readonly ManualResetEventSlim Done = new ManualResetEventSlim(false);
        }
        static readonly ConcurrentQueue<Job> _jobs = new ConcurrentQueue<Job>();

        static readonly object _cacheLock = new object();
        static byte[] _cacheJpeg; static string _cacheKey, _cacheUsed; static DateTime _cacheAt;

        static UnityFrameServer()
        {
            _version = Application.unityVersion;
            _noGraphics = SystemInfo.graphicsDeviceType == UnityEngine.Rendering.GraphicsDeviceType.Null;
            EditorApplication.update -= Tick;
            EditorApplication.update += Tick;
            AssemblyReloadEvents.beforeAssemblyReload -= Stop;
            AssemblyReloadEvents.beforeAssemblyReload += Stop;
            EditorApplication.quitting -= Stop;
            EditorApplication.quitting += Stop;
            Start();
        }

        static int ResolvePort()
        {
            var env = Environment.GetEnvironmentVariable("CMCP_UNITY_FRAME_PORT");
            if (int.TryParse(env, out var p) && p > 0 && p < 65536) return p;
            p = EditorPrefs.GetInt(PortPref, DefaultPort);
            return p > 0 && p < 65536 ? p : DefaultPort;
        }

        public static void Start()
        {
            if (Running) return;
            Port = ResolvePort();
            try
            {
                var l = new HttpListener();
                l.Prefixes.Add($"http://127.0.0.1:{Port}/");
                l.Start();
                _listener = l;
                WriteToken();
                new Thread(Loop) { IsBackground = true, Name = "Unity frame server" }.Start(l);
            }
            catch (Exception e)
            {
                _listener = null;
                Debug.Log($"[ClaudePanel] Viewport server not started on 127.0.0.1:{Port}: {e.Message}");
            }
        }

        static void WriteToken()
        {
            var bytes = new byte[24];
            using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
            _token = BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
            try
            {
                var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "cmcp");
                Directory.CreateDirectory(dir);
                TokenPath = Path.Combine(dir, "unity-frame-token.txt");
                File.WriteAllText(TokenPath, _token);
            }
            catch (Exception e) { Debug.Log("[ClaudePanel] Viewport server token file not written: " + e.Message); }
        }

        public static void Stop()
        {
            var l = _listener; _listener = null;
            try { l?.Stop(); l?.Close(); } catch { }
            while (_jobs.TryDequeue(out var j)) { j.Error = new Exception("stopping"); j.Done.Set(); }
        }

        // ------------------------------------------------------------------ main thread

        static void Tick()
        {
            var now = DateTime.UtcNow.Ticks;
            var prev = Interlocked.Exchange(ref _lastTickTicks, now);
            if (prev != 0)
            {
                var gap = (now - prev) / (double)TimeSpan.TicksPerSecond;
                _tickGapSec = _tickGapSec <= 0 ? gap : _tickGapSec * 0.8 + gap * 0.2;
            }
            int n = 0;
            while (n++ < 8 && _jobs.TryDequeue(out var job))
            {
                try { job.Result = job.Work(); }
                catch (Exception e) { job.Error = e; }
                finally { job.Done.Set(); }
            }
        }

        // Runs fn on the main thread; false on timeout (editor throttled or busy).
        static bool OnMain(Func<object> fn, int timeoutMs, out object result, out Exception error)
        {
            var job = new Job { Work = fn };
            _jobs.Enqueue(job);
            var ok = job.Done.Wait(timeoutMs);
            result = job.Result; error = job.Error;
            return ok;
        }

        class Frame { public byte[] Jpeg; public string Used; }

        static Frame RenderFrame(int w, string view)
        {
            if (_noGraphics) throw new Exception("this editor runs without a graphics device (-nographics)");
            Camera cam = null; string used = "scene";
            if (view == "scene")
            {
                var sv = SceneView.lastActiveSceneView;
                if (sv != null && sv.camera != null) cam = sv.camera;
            }
            if (cam == null) { cam = Camera.main ?? UnityEngine.Object.FindAnyObjectByType<Camera>(); used = "game"; }
            if (cam == null) throw new Exception(view == "scene" ? "no Scene view open and no camera in the scene" : "no camera in the scene");

            float aspect = cam.pixelHeight > 0 ? cam.pixelWidth / (float)cam.pixelHeight : 16f / 9f;
            if (aspect < 0.5f || aspect > 4f) aspect = 16f / 9f;
            int h = Mathf.Clamp(Mathf.RoundToInt(w / aspect) & ~1, 90, 1920);

            var rt = RenderTexture.GetTemporary(w, h, 24, RenderTextureFormat.ARGB32);
            var prevTarget = cam.targetTexture;
            var prevActive = RenderTexture.active;
            var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
            try
            {
                cam.targetTexture = rt;
                cam.Render();
                RenderTexture.active = rt;
                tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
                tex.Apply(false);
                return new Frame { Jpeg = tex.EncodeToJPG(80), Used = used };
            }
            finally
            {
                cam.targetTexture = prevTarget;
                RenderTexture.active = prevActive;
                RenderTexture.ReleaseTemporary(rt);
                UnityEngine.Object.DestroyImmediate(tex);
            }
        }

        static string OneLineScene()
        {
            var scene = UnityEngine.SceneManagement.SceneManager.GetActiveScene();
            var roots = scene.GetRootGameObjects();
            var names = string.Join(", ", roots.Take(12).Select(r => r.name)) + (roots.Length > 12 ? ", …" : "");
            return $"{(string.IsNullOrEmpty(scene.name) ? "Untitled" : scene.name)}{(scene.isDirty ? " (unsaved)" : "")}: " +
                   $"{roots.Length} root object(s): {names}; console {ClaudeBridge.ErrorCount} error(s)";
        }

        static string LookB64(string view)
        {
            var r = LocalTools.Call("look", new Dictionary<string, object> { ["view"] = view });
            if (!r.Ok || string.IsNullOrEmpty(r.ImageDataUri)) throw new Exception(r.Text);
            var i = r.ImageDataUri.IndexOf(',');
            return i >= 0 ? r.ImageDataUri.Substring(i + 1) : r.ImageDataUri;
        }

        // ------------------------------------------------------------------ HTTP thread

        static bool Throttled()
        {
            var last = Interlocked.Read(ref _lastTickTicks);
            var since = last == 0 ? 99 : (DateTime.UtcNow.Ticks - last) / (double)TimeSpan.TicksPerSecond;
            return since > 0.5 || _tickGapSec > 0.25;
        }

        static void Loop(object o)
        {
            var l = (HttpListener)o;
            while (l.IsListening)
            {
                HttpListenerContext ctx;
                try { ctx = l.GetContext(); } catch { break; }
                ThreadPool.QueueUserWorkItem(_ =>
                {
                    try { Handle(ctx); }
                    catch (Exception e) { try { JsonReply(ctx.Response, 500, Err(e.Message)); } catch { } }
                    finally { try { ctx.Response.Close(); } catch { } }
                });
            }
        }

        static bool OriginOk(string origin) =>
            origin == "http://127.0.0.1:8188" || origin == "http://localhost:8188";

        static bool HostOk(string host) =>
            host == "127.0.0.1:" + Port || host == "localhost:" + Port;   // blocks DNS-rebinding pages

        static void Handle(HttpListenerContext ctx)
        {
            var req = ctx.Request; var res = ctx.Response;
            res.Headers["Cache-Control"] = "no-store";
            if (!HostOk(req.Headers["Host"])) { Text(res, 403, "bad host"); return; }
            var origin = req.Headers["Origin"];
            if (!string.IsNullOrEmpty(origin))
            {
                if (!OriginOk(origin)) { Text(res, 403, "forbidden origin"); return; }
                res.Headers["Access-Control-Allow-Origin"] = origin;
                res.Headers["Vary"] = "Origin";
            }
            var path = req.Url.AbsolutePath;

            if (req.HttpMethod == "OPTIONS")   // CORS preflight from the ComfyUI page
            {
                if (string.IsNullOrEmpty(origin)) { Text(res, 403, "preflight needs an Origin"); return; }
                res.Headers["Access-Control-Allow-Methods"] = "GET, POST";
                res.Headers["Access-Control-Allow-Headers"] = "Content-Type, X-CMCP-Token";
                res.Headers["Access-Control-Max-Age"] = "600";
                res.StatusCode = 204; return;
            }

            if (req.HttpMethod == "GET")
            {
                switch (path)
                {
                    case "/status":
                        JsonReply(res, 200, new Dictionary<string, object>
                        {
                            ["online"] = true, ["app"] = "unity", ["version"] = _version, ["view"] = _lastView,
                            ["throttled"] = Throttled(), ["graphics"] = !_noGraphics, ["port"] = Port,
                        });
                        return;
                    case "/frame.jpg": Frame_(req, res); return;
                    case "/ops": JsonReply(res, 200, new Dictionary<string, object> { ["ops"] = OpsList() }); return;
                }
                Text(res, 404, "routes: GET /status, /frame.jpg, /ops; POST /op, /look, /select"); return;
            }

            if (req.HttpMethod != "POST") { res.Headers["Allow"] = "GET, POST"; Text(res, 405, "GET or POST only"); return; }
            if (string.IsNullOrEmpty(origin))
            {
                var tok = req.Headers["X-CMCP-Token"];
                if (string.IsNullOrEmpty(_token) || tok != _token)
                { Text(res, 403, "POST without an Origin needs the X-CMCP-Token header (token file: " + TokenPath + ")"); return; }
            }
            if (req.ContentLength64 > MaxBody) { Text(res, 413, "body too large"); return; }
            string body;
            using (var sr = new StreamReader(req.InputStream, Encoding.UTF8)) body = sr.ReadToEnd();
            Dictionary<string, object> a;
            try { a = (string.IsNullOrWhiteSpace(body) ? new Dictionary<string, object>() : Json.Parse(body)) as Dictionary<string, object>; }
            catch (Exception e) { JsonReply(res, 400, Err("bad JSON: " + e.Message)); return; }
            if (a == null) { JsonReply(res, 400, Err("body must be a JSON object")); return; }

            switch (path)
            {
                case "/op": Op(res, a); return;
                case "/look": Look(res, a); return;
                case "/select": Select(res, a); return;
            }
            Text(res, 404, "routes: GET /status, /frame.jpg, /ops; POST /op, /look, /select");
        }

        static void Frame_(HttpListenerRequest req, HttpListenerResponse res)
        {
            var view = req.QueryString["view"] == "game" ? "game" : "scene";
            int w = DefaultWidth;
            if (int.TryParse(req.QueryString["w"], out var qw)) w = Mathf.Clamp(qw, MinWidth, MaxWidth);
            w &= ~1;
            _lastView = view;
            var key = view + ":" + w;
            lock (_cacheLock)
                if (_cacheJpeg != null && _cacheKey == key && (DateTime.UtcNow - _cacheAt).TotalSeconds < CacheSec)
                { SendFrame(res, _cacheJpeg, _cacheUsed, false); return; }

            if (!OnMain(() => RenderFrame(w, view), 3000, out var r, out var err))
            {
                lock (_cacheLock)
                    if (_cacheJpeg != null) { SendFrame(res, _cacheJpeg, _cacheUsed, true); return; }
                Text(res, 503, "editor is busy or throttled; set Interaction Mode to No Throttling"); return;
            }
            if (err != null || !(r is Frame f)) { Text(res, 503, err?.Message ?? "no frame"); return; }
            lock (_cacheLock) { _cacheJpeg = f.Jpeg; _cacheKey = key; _cacheUsed = f.Used; _cacheAt = DateTime.UtcNow; }
            SendFrame(res, f.Jpeg, f.Used, false);
        }

        static List<object> OpsList() =>
            LocalTools.Schemas().OfType<Dictionary<string, object>>()
                .Select(t => t["function"] as Dictionary<string, object>)
                .Where(fn => fn != null && OpNames.Contains(fn["name"] as string))
                .Select(fn => (object)new Dictionary<string, object>
                    { ["op"] = fn["name"], ["description"] = fn["description"], ["args"] = fn["parameters"] })
                .ToList();

        static void Op(HttpListenerResponse res, Dictionary<string, object> a)
        {
            var op = Json.GetStr(a, "op", "") ?? "";
            if (!OpNames.Contains(op))
            { JsonReply(res, 400, Err($"unknown op '{op}'. ops: {string.Join(", ", OpNames)}")); return; }
            var args = a.TryGetValue("args", out var av) && av is Dictionary<string, object> d ? d : new Dictionary<string, object>();
            if (!OnMain(() => LocalTools.Call(op, args), 30000, out var r, out var err))
            { JsonReply(res, 503, Err("editor did not run the op in 30 s (throttled or busy)")); return; }
            if (err != null) { JsonReply(res, 500, Err(err.Message)); return; }
            var t = (LocalTools.Result)r;
            var o = new Dictionary<string, object> { ["ok"] = t.Ok, ["result"] = t.Text, ["summary"] = t.Summary };
            if (!t.Ok) o["error"] = t.Text;
            JsonReply(res, 200, o);
        }

        static void Look(HttpListenerResponse res, Dictionary<string, object> a)
        {
            var view = Json.GetStr(a, "view", "scene") == "game" ? "game" : "scene";
            if (!OnMain(() => new[] { LookB64(view), OneLineScene() }, 15000, out var r, out var err))
            { JsonReply(res, 503, Err("editor did not answer in 15 s (throttled or busy)")); return; }
            if (err != null) { JsonReply(res, 200, Err(err.Message)); return; }
            var p = (string[])r;
            JsonReply(res, 200, new Dictionary<string, object> { ["ok"] = true, ["image"] = p[0], ["scene"] = p[1] });
        }

        static void Select(HttpListenerResponse res, Dictionary<string, object> a)
        {
            var names = (a.TryGetValue("names", out var nv) && nv is List<object> l ? l : new List<object>())
                .Select(x => x?.ToString()).Where(x => !string.IsNullOrEmpty(x)).ToList();
            if (names.Count == 0) { JsonReply(res, 400, Err("names must be a non-empty list")); return; }
            if (!OnMain(() =>
                {
                    var found = new List<GameObject>(); var missing = new List<object>();
                    foreach (var n in names) { var g = LocalTools.Find(n); if (g) found.Add(g); else missing.Add(n); }
                    Selection.objects = found.Cast<UnityEngine.Object>().ToArray();   // selection is undoable by Unity itself
                    var sv = SceneView.lastActiveSceneView;
                    if (sv != null && found.Count > 0) { sv.FrameSelected(false, true); sv.Repaint(); }
                    string img = null;
                    try { img = LookB64("scene"); } catch { }
                    return new object[] { found.Count, missing, img };
                }, 15000, out var r, out var err))
            { JsonReply(res, 503, Err("editor did not answer in 15 s (throttled or busy)")); return; }
            if (err != null) { JsonReply(res, 500, Err(err.Message)); return; }
            var p = (object[])r;
            var o = new Dictionary<string, object> { ["ok"] = (int)p[0] > 0, ["missing"] = p[1], ["image"] = p[2] };
            if ((int)p[0] == 0) o["error"] = "none of those objects were found";
            JsonReply(res, 200, o);
        }

        // ------------------------------------------------------------------ replies

        static Dictionary<string, object> Err(string m) => new Dictionary<string, object> { ["ok"] = false, ["error"] = m };

        static void SendFrame(HttpListenerResponse res, byte[] jpeg, string used, bool stale)
        {
            res.Headers["X-View"] = used ?? "scene";
            if (stale) res.Headers["X-Stale"] = "1";
            Send(res, 200, "image/jpeg", jpeg);
        }

        static void JsonReply(HttpListenerResponse res, int code, object o) =>
            Send(res, code, "application/json", Encoding.UTF8.GetBytes(Json.Write(o)));

        static void Text(HttpListenerResponse res, int code, string msg) =>
            Send(res, code, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes(msg));

        static void Send(HttpListenerResponse res, int code, string type, byte[] body)
        {
            res.StatusCode = code; res.ContentType = type; res.ContentLength64 = body.Length;
            res.OutputStream.Write(body, 0, body.Length);
        }
    }
}
