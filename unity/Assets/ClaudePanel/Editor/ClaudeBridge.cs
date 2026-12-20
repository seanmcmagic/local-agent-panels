// ClaudeBridge.cs — the command channel between the claude-web-rig bridge and
// this Unity editor.
//
// Shape (identical to the Chrome extension's, one namespace over):
//     agent --(tools/call)--> bridge queue --(GET /poll?client=unity)--> here
//     here  --(POST /result)--> bridge --> agent
//
// Deliberate omission: there is NO C# eval op. Unity has no built-in scripting
// eval, and the workarounds (emit a script, force a domain reload, invoke by
// reflection) trade a 3-5s stall and a chance of wedging the project against a
// convenience. Instead the agent writes real .cs FILES with its own file tools
// and calls unity_refresh. Every change is then a reviewable file on disk
// rather than an invisible one-shot mutation, which is also what this project's
// ARCHITECTURE_RULES.md expects.
//
// Everything here runs on the editor's main thread via EditorApplication.update.
// UnityWebRequest is used rather than HttpClient so requests are pumped by the
// editor loop and never block it.

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.SceneManagement;

namespace ClaudePanel
{
    [InitializeOnLoad]
    public static class ClaudeBridge
    {
        public const string DefaultUrl = "http://127.0.0.1:8791";

        // Survives domain reloads (script recompiles) so the poller restarts by
        // itself — otherwise the first unity_refresh would kill the very channel
        // that asked for it.
        public static string Url
        {
            get => EditorPrefs.GetString("ClaudePanel.Url", DefaultUrl);
            set => EditorPrefs.SetString("ClaudePanel.Url", value);
        }

        public static bool Enabled
        {
            get => EditorPrefs.GetBool("ClaudePanel.Enabled", true);
            set { EditorPrefs.SetBool("ClaudePanel.Enabled", value); }
        }

        public static string Status { get; private set; } = "idle";
        public static bool Connected { get; private set; }
        public static event Action Changed;

        static string _token;
        static double _nextPoll;
        static bool _busy;
        static double _busySince;
        static UnityWebRequest _inflight;

        // A request only clears _busy from its completed callback, and that callback
        // is pumped by the editor loop. Unity THROTTLES that loop when the editor is
        // in the background, so a poll started just before focus is lost can never
        // complete — leaving _busy stuck true and the poller permanently wedged even
        // after focus returns. This watchdog is what makes it self-heal.
        const double BusyWatchdogSec = 45.0;

        // Console capture. Unity's console window is not readable from script,
        // so we mirror everything into our own ring buffer instead.
        struct Entry
        {
            public string Message, Stack, Time;
            public LogType Type;
        }
        static readonly List<Entry> _log = new List<Entry>();
        const int LogCap = 400;

        const string LogKey = "ClaudePanel.LogBuffer";

        static ClaudeBridge()
        {
            RestoreLog();
            Application.logMessageReceived -= OnLog;
            Application.logMessageReceived += OnLog;
            EditorApplication.update -= Tick;
            EditorApplication.update += Tick;
            // Compiling reloads the app domain and wipes every static above.
            // Compile ERRORS are logged just before that happens, so without
            // this the one thing we most need to report is the one thing that
            // never survives. SessionState lives until the editor quits.
            AssemblyReloadEvents.beforeAssemblyReload -= PersistLog;
            AssemblyReloadEvents.beforeAssemblyReload += PersistLog;
        }

        // ASCII record/unit separators, declared rather than typed literally:
        // raw control characters in source do not survive every editor and tool.
        static readonly char RS = (char)30;
        static readonly char US = (char)31;

        static void PersistLog()
        {
            var sb = new StringBuilder();
            foreach (var e in _log)
            {
                sb.Append((int)e.Type).Append(US)
                  .Append(e.Time).Append(US)
                  .Append((e.Message ?? "").Replace(RS, ' ').Replace(US, ' ')).Append(RS);
            }
            SessionState.SetString(LogKey, sb.ToString());
        }

        static void RestoreLog()
        {
            var raw = SessionState.GetString(LogKey, "");
            if (string.IsNullOrEmpty(raw)) return;
            foreach (var rec in raw.Split(RS))
            {
                if (string.IsNullOrEmpty(rec)) continue;
                var f = rec.Split(US);
                if (f.Length < 3 || !int.TryParse(f[0], out var t)) continue;
                _log.Add(new Entry { Type = (LogType)t, Time = f[1], Message = f[2], Stack = "" });
            }
        }

        static void OnLog(string msg, string stack, LogType type)
        {
            _log.Add(new Entry
            {
                Message = msg,
                Stack = stack,
                Type = type,
                Time = DateTime.Now.ToString("HH:mm:ss", CultureInfo.InvariantCulture),
            });
            if (_log.Count > LogCap) _log.RemoveRange(0, _log.Count - LogCap);
        }

        static void Note(string s)
        {
            Status = s;
            Changed?.Invoke();
        }

        // ------------------------------------------------------------- polling

        static void Tick()
        {
            if (!Enabled || Application.isBatchMode) return;
            if (_busy)
            {
                if (EditorApplication.timeSinceStartup - _busySince < BusyWatchdogSec) return;
                // Stalled. Abandon the in-flight request and recover.
                try { if (_inflight != null) _inflight.Abort(); } catch { /* already dead */ }
                _inflight = null;
                _busy = false;
                Note("poll stalled - recovered");
            }
            if (EditorApplication.timeSinceStartup < _nextPoll) return;
            _nextPoll = EditorApplication.timeSinceStartup + 1.0;
            if (string.IsNullOrEmpty(_token)) { Handshake(); return; }
            Poll();
        }

        static void Handshake()
        {
            _busy = true;
            _busySince = EditorApplication.timeSinceStartup;
            var req = UnityWebRequest.Get(Url + "/handshake");
            req.timeout = 5;
            req.SendWebRequest().completed += _ =>
            {
                _busy = false;
                if (req.result == UnityWebRequest.Result.Success)
                {
                    try
                    {
                        _token = JsonUtility.FromJson<TokenReply>(req.downloadHandler.text).token;
                        Connected = !string.IsNullOrEmpty(_token);
                        Note(Connected ? "connected" : "no token in handshake");
                    }
                    catch (Exception e) { Note("bad handshake: " + e.Message); }
                }
                else
                {
                    Connected = false;
                    Note("bridge not running on " + Url);
                }
                req.Dispose();
            };
        }

        static void Poll()
        {
            _busy = true;
            _busySince = EditorApplication.timeSinceStartup;
            _inflight = UnityWebRequest.Get(Url + "/poll?client=unity");
            _inflight.SetRequestHeader("x-webrig-token", _token);
            _inflight.timeout = 30;
            var req = _inflight;
            req.SendWebRequest().completed += _ =>
            {
                _busy = false;
                _inflight = null;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    Connected = false;
                    // A 401 means the bridge restarted and minted a new token.
                    if (req.responseCode == 401) _token = null;
                    Note("poll failed: " + req.error);
                    req.Dispose();
                    return;
                }
                Connected = true;
                if (Status != "connected") Note("connected");
                var body = req.downloadHandler.text;
                req.Dispose();
                foreach (var cmd in Commands.Parse(body)) Run(cmd);
            };
        }

        static void Run(Commands.Command cmd)
        {
            string payload;
            bool ok = true;
            try { payload = Ops.Execute(cmd.op, cmd.args); }
            catch (Exception e)
            {
                ok = false;
                payload = e.Message + "\n" + e.StackTrace;
            }
            Reply(cmd.id, ok, payload);
        }

        static void Reply(string id, bool ok, string payload)
        {
            // payload is already-formatted TEXT or a JSON object string; the
            // bridge passes it through untouched.
            var json = "{\"id\":" + Json.Str(id) + ",\"ok\":" + (ok ? "true" : "false") +
                       ",\"payload\":" + (payload != null && payload.StartsWith("{") ? payload : Json.Str(payload)) + "}";
            var req = new UnityWebRequest(Url + "/result", "POST")
            {
                uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(json)),
                downloadHandler = new DownloadHandlerBuffer(),
                timeout = 30,
            };
            req.SetRequestHeader("content-type", "application/json");
            req.SetRequestHeader("x-webrig-token", _token);
            req.SendWebRequest().completed += _ => req.Dispose();
        }

        // Assigned by JsonUtility through reflection, which the compiler cannot see.
#pragma warning disable 649
        [Serializable] class TokenReply { public string token; }
#pragma warning restore 649

        // -------------------------------------------------------- console read

        public static string ReadConsole(string level, int limit, bool clear)
        {
            IEnumerable<Entry> src = _log;
            if (level == "error")
                src = src.Where(e => e.Type == LogType.Error || e.Type == LogType.Exception || e.Type == LogType.Assert);
            else if (level == "warning")
                src = src.Where(e => e.Type == LogType.Warning);

            var all = src.ToList();
            var errors = _log.Count(e => e.Type == LogType.Error || e.Type == LogType.Exception || e.Type == LogType.Assert);
            var warns = _log.Count(e => e.Type == LogType.Warning);

            var take = all.Skip(Math.Max(0, all.Count - limit)).ToList();
            var sb = new StringBuilder();
            sb.AppendLine($"{errors} error(s), {warns} warning(s) in the last {_log.Count} entries. Showing {take.Count}.");
            if (take.Count == 0) sb.AppendLine("(nothing matched)");
            foreach (var e in take)
            {
                sb.AppendLine($"[{e.Time}] {e.Type}: {Trim(e.Message, 400)}");
                if ((e.Type == LogType.Exception || e.Type == LogType.Error) && !string.IsNullOrEmpty(e.Stack))
                    sb.AppendLine("    " + Trim(e.Stack.Replace("\n", " | "), 300));
            }
            if (clear) _log.Clear();
            return sb.ToString();
        }

        public static void ClearLog() => _log.Clear();
        public static int ErrorCount =>
            _log.Count(e => e.Type == LogType.Error || e.Type == LogType.Exception || e.Type == LogType.Assert);
        public static int WarningCount => _log.Count(e => e.Type == LogType.Warning);

        public static string Trim(string s, int n) =>
            string.IsNullOrEmpty(s) ? "" : (s.Length <= n ? s : s.Substring(0, n) + "…");
    }
}
