// LocalAgent.Claude.cs — the "Claude" agent backend: Claude Code on the user's own subscription
// drives the editor through UnityMcpServer (the same 8 tools the local model uses). Nothing runs on
// the GPU, which matters when the local model and a visible editor would fight over it.
//
// Mirrors bridge/server.mjs in this repo: `claude -p --output-format stream-json` with the
// prompt on stdin, --strict-mcp-config so it sees only this editor's tools, --resume for follow-ups.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using UnityEditor;
using UnityEngine;

namespace ClaudePanel
{
    public static partial class LocalAgent
    {
        public const string BackendLocal = "local", BackendClaude = "claude";

        /// <summary>Which agent drives the panel: the local OpenAI-compatible server, or Claude Code.</summary>
        public static string Backend
        {
            get => EditorPrefs.GetString("ClaudePanel.Local.Backend", BackendLocal);
            set { EditorPrefs.SetString("ClaudePanel.Local.Backend", value); _backend = value; Model = ""; ContextSize = 0; Online = null; _changed = true; }
        }
        static volatile string _backend = BackendLocal;

        /// <summary>Claude model alias or id for --model; empty = Claude Code's own default.</summary>
        public static string ClaudeModel
        {
            get => EditorPrefs.GetString("ClaudePanel.Local.ClaudeModel", "");
            set { EditorPrefs.SetString("ClaudePanel.Local.ClaudeModel", value); _claudeModel = value; }
        }
        static volatile string _claudeModel = "";

        public static bool IsCloud => _backend == BackendClaude;

        /// <summary>Told to MCP clients at initialize; the local model gets the same text as its system prompt.</summary>
        public static string ToolBrief => SystemPrompt;

        static string _claudeSession = "";   // --resume id, kept across turns and domain reloads
        static volatile Process _proc;
        static string _claudeExe;

        static void InitBackend()
        {
            _backend = Backend;
            _claudeModel = ClaudeModel;
        }

        /// <summary>Find the claude CLI on PATH (claude.exe from the native installer, claude.cmd from npm).</summary>
        static string FindClaude()
        {
            if (_claudeExe != null && File.Exists(_claudeExe)) return _claudeExe;
            var dirs = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator).ToList();
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            dirs.Add(Path.Combine(home, ".local", "bin"));
            dirs.Add(Path.Combine(home, "npm-global"));
            dirs.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "npm"));
            foreach (var d in dirs.Where(x => !string.IsNullOrWhiteSpace(x)))
                foreach (var n in new[] { "claude.exe", "claude.cmd" })
                {
                    var p = Path.Combine(d.Trim(), n);
                    if (File.Exists(p)) return _claudeExe = p;
                }
            return null;
        }

        static void CheckClaude()
        {
            var exe = FindClaude();
            Online = exe != null;
            if (string.IsNullOrEmpty(Model)) Model = string.IsNullOrEmpty(_claudeModel) ? "claude" : _claudeModel;
        }

        /// <summary>
        /// A tool call from an MCP client (UnityMcpServer's thread): runs on the main thread, shows as a
        /// step card, and lands in ToolTrace, exactly like a local-model call.
        /// </summary>
        public static LocalTools.Result CallToolForClient(string name, Dictionary<string, object> args)
        {
            var sw = Stopwatch.StartNew();
            LocalTools.Result r;
            try
            {
                r = OnMain(() => LocalTools.Call(name, args), name == "run_csharp" ? 180000 : 120000);
                if (r.ImageDataUri != null) LastLookPath = r.ImagePath ?? "";
                Log(r.Ok ? "tool" : "error", r.Summary, name);
            }
            catch (Exception e)
            {
                r = new LocalTools.Result { Ok = false, Text = "Tool failed: " + e.Message, Summary = "Tool failed: " + e.Message };
                Log("error", ClaudeBridge.Trim(r.Text, 160), name);
            }
            ToolTrace.Add($"{name} ({sw.ElapsedMilliseconds} ms) {ClaudeBridge.Trim(Json.Write(args), 300)} => {ClaudeBridge.Trim(r.Text, 200)}");
            return r;
        }

        static void RunClaude(string text, string projectDir, string tempDir)
        {
            var sw = Stopwatch.StartNew();
            var stderr = new StringBuilder();
            try
            {
                // No "use" record = nobody agreed to send this scene to Claude: don't start (LESSONS 8).
                if (Json.GetStr(LastRun.Consent ?? new Dictionary<string, object>(), "choice", "") != "use")
                {
                    Log("error", "Claude was not started: nobody has agreed to send this scene to Claude yet. Pick Claude in settings and answer the card.");
                    return;
                }
                var exe = FindClaude() ?? throw new Exception("Claude Code (the claude CLI) is not installed or not on PATH.");
                string err = null;
                if (!OnMain(() => UnityMcpServer.Ensure(out err))) throw new Exception("could not start the Unity MCP endpoint: " + err);
                var cfg = UnityMcpServer.WriteClientConfig(tempDir);

                var args = new List<string>
                {
                    "-p", "--output-format", "stream-json", "--verbose",
                    "--mcp-config", cfg, "--strict-mcp-config",
                    "--allowedTools", "mcp__" + UnityMcpServer.ServerName,
                    // Scene work goes through the Unity tools only: no shell, no file edits, no web, no subagents.
                    "--disallowedTools", "Bash,Edit,Write,MultiEdit,NotebookEdit,Task,WebFetch,WebSearch,KillShell,BashOutput",
                    "--append-system-prompt", SystemPrompt + " Your Unity tools are the mcp__unity__* tools; use them, not files or a shell.",
                };
                if (!string.IsNullOrEmpty(_claudeModel)) { args.Add("--model"); args.Add(_claudeModel); }
                if (!string.IsNullOrEmpty(_claudeSession)) { args.Add("--resume"); args.Add(_claudeSession); }

                var psi = new ProcessStartInfo
                {
                    UseShellExecute = false, CreateNoWindow = true,
                    RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                    StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
                    WorkingDirectory = projectDir,
                };
                if (exe.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase))
                {
                    psi.FileName = Environment.GetEnvironmentVariable("ComSpec") ?? "cmd.exe";
                    psi.Arguments = "/d /s /c \"" + Quote(exe) + " " + string.Join(" ", args.Select(Quote)) + "\"";
                }
                else
                {
                    psi.FileName = exe;
                    psi.Arguments = string.Join(" ", args.Select(Quote));
                }
                // A Unity started from inside a Claude Code session inherits its markers; a nested claude refuses them.
                foreach (var k in new[] { "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SSE_PORT" })
                    psi.EnvironmentVariables.Remove(k);

                var p = Process.Start(psi) ?? throw new Exception("could not start claude");
                _proc = p;
                p.ErrorDataReceived += (_, e) => { if (e.Data != null) lock (stderr) stderr.AppendLine(e.Data); };
                p.BeginErrorReadLine();
                p.StandardInput.Write(text);   // the prompt on stdin, never argv: no quoting traps
                p.StandardInput.Close();

                string line;
                var gotResult = false;
                while ((line = p.StandardOutput.ReadLine()) != null)
                {
                    if (line.Length == 0 || line[0] != '{') continue;
                    Dictionary<string, object> ev;
                    try { ev = Json.Parse(line) as Dictionary<string, object>; } catch { continue; }
                    if (ev == null) continue;
                    gotResult |= OnClaudeEvent(ev, sw);
                }
                p.WaitForExit(10000);
                if (_stop) Log("info", "stopped");
                else if (!gotResult)
                {
                    string tail;
                    lock (stderr) tail = stderr.ToString().Trim();
                    Log("error", ClaudeBridge.Trim($"Claude Code exited ({(p.HasExited ? p.ExitCode.ToString() : "?")}) without a reply. {tail}", 300));
                }
            }
            catch (Exception e)
            {
                Log("error", ClaudeBridge.Trim($"{e.GetType().Name}: {e.Message}", 240));
            }
            finally
            {
                _proc = null;
                Busy = false;
                _changed = true;
            }
        }

        /// <summary>One stream-json event. Returns true for the final result.</summary>
        static bool OnClaudeEvent(Dictionary<string, object> ev, Stopwatch sw)
        {
            var type = Json.GetStr(ev, "type", "");
            if (type == "system" && Json.GetStr(ev, "subtype", "") == "init")
            {
                _claudeSession = Json.GetStr(ev, "session_id", _claudeSession);
                var m = Json.GetStr(ev, "model", "");
                if (m.Length > 0) Model = m;
                Online = true;
                _changed = true;
                return false;
            }
            if (type == "assistant" && ev.TryGetValue("message", out var mo) && mo is Dictionary<string, object> msg &&
                msg.TryGetValue("content", out var co) && co is List<object> parts)
            {
                // A refusal is recorded plainly in the results, never worked around (consent card rules).
                if (Json.GetStr(msg, "stop_reason", "") == "refusal")
                    LastRun.Refused.Add(ClaudeBridge.Trim(string.Join(" ", parts.OfType<Dictionary<string, object>>()
                        .Where(x => Json.GetStr(x, "type", "") == "text").Select(x => Json.GetStr(x, "text", ""))), 1000));
                foreach (var part in parts.OfType<Dictionary<string, object>>())
                {
                    var pt = Json.GetStr(part, "type", "");
                    if (pt == "text")
                    {
                        var t = (Json.GetStr(part, "text", "") ?? "").Trim();
                        if (t.Length > 0) Log("agent", t);
                    }
                    else if (pt == "tool_use")
                    {
                        var n = Json.GetStr(part, "name", "");
                        // Unity tools show as step cards when they run; anything else is worth a line.
                        // ToolSearch is Claude Code loading the deferred MCP tool list: plumbing, not a step.
                        if (!n.StartsWith("mcp__" + UnityMcpServer.ServerName + "__") && n != "ToolSearch") Log("info", "Claude used " + n);
                    }
                }
                if (msg.TryGetValue("usage", out var uo) && uo is Dictionary<string, object> u)
                {
                    var used = Json.GetInt(u, "input_tokens", 0) + Json.GetInt(u, "cache_read_input_tokens", 0) +
                               Json.GetInt(u, "cache_creation_input_tokens", 0) + Json.GetInt(u, "output_tokens", 0);
                    if (used > 0) ContextUsed = used;
                }
                _changed = true;
                return false;
            }
            if (type == "result")
            {
                _claudeSession = Json.GetStr(ev, "session_id", _claudeSession);
                var stat = new RoundStat { Round = Stats.Count + 1, WallMs = sw.Elapsed.TotalMilliseconds };
                if (ev.TryGetValue("usage", out var uo) && uo is Dictionary<string, object> u)
                {
                    stat.PromptTokens = Json.GetInt(u, "input_tokens", 0) + Json.GetInt(u, "cache_read_input_tokens", 0) + Json.GetInt(u, "cache_creation_input_tokens", 0);
                    stat.CompletionTokens = Json.GetInt(u, "output_tokens", 0);
                }
                stat.ToolCalls = Json.GetInt(ev, "num_turns", 0);
                Stats.Add(stat);
                if (ev.TryGetValue("modelUsage", out var mu) && mu is Dictionary<string, object> models)
                    foreach (var mv in models.Values.OfType<Dictionary<string, object>>())
                    {
                        var w = Json.GetInt(mv, "contextWindow", 0);
                        if (w > 0) ContextSize = w;
                    }
                if (ev.TryGetValue("is_error", out var ie) && ie is bool bad && bad)
                    Log("error", ClaudeBridge.Trim("Claude Code: " + Json.GetStr(ev, "result", Json.GetStr(ev, "subtype", "error")), 300));
                _changed = true;
                return true;
            }
            return false;
        }

        static void KillClaude()
        {
            var p = _proc;
            if (p == null) return;
            try
            {
                // cmd.exe wraps claude when it is the npm shim: end the whole tree.
                Process.Start(new ProcessStartInfo("taskkill", $"/T /F /PID {p.Id}") { CreateNoWindow = true, UseShellExecute = false })?.WaitForExit(5000);
            }
            catch { try { p.Kill(); } catch { } }
        }

        static string Quote(string a)
        {
            if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"', '&', '|', '<', '>', '^', '(', ')', '%', '!', ',', ';' }) < 0) return a;
            return "\"" + a.Replace("\\\"", "\\\\\"").Replace("\"", "\\\"") + "\"";
        }
    }
}
