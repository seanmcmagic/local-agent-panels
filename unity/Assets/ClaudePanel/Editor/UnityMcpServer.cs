// UnityMcpServer.cs — the panel's 7 Unity tools (LocalTools) served as an MCP endpoint, so any
// MCP-capable agent (Claude Code today; Qwen Code, Codex, Gemini CLI later) drives the editor with
// exactly the tools the local model uses.
//
//   POST http://127.0.0.1:<port>/mcp   (MCP streamable HTTP, JSON responses, no SSE needed)
//   Authorization: Bearer <token>      (a new random token per editor session)
//
// Bound to 127.0.0.1 only. Started on demand by a cloud backend; stopped on domain reload / quit.
// Requests arrive on a thread-pool thread; tools still run on Unity's main thread via LocalAgent.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using UnityEditor;

namespace ClaudePanel
{
    public static class UnityMcpServer
    {
        public const string ServerName = "unity";
        static HttpListener _listener;
        public static int Port { get; private set; }
        public static string Token { get; private set; }
        public static bool Running => _listener != null && _listener.IsListening;
        public static string Url => $"http://127.0.0.1:{Port}/mcp";

        /// <summary>Start (or keep) the endpoint. Returns false and a reason if no port could be bound.</summary>
        public static bool Ensure(out string error)
        {
            error = null;
            if (Running) return true;
            if (Token == null)
            {
                var b = new byte[24];
                using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
                Token = Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
            }
            for (var port = 8793; port < 8813; port++)
            {
                var l = new HttpListener();
                l.Prefixes.Add($"http://127.0.0.1:{port}/");
                try { l.Start(); }
                catch (Exception e) { error = e.Message; try { l.Close(); } catch { } continue; }
                _listener = l;
                Port = port;
                var t = new Thread(Loop) { IsBackground = true, Name = "Unity MCP server" };
                t.Start(l);
                AssemblyReloadEvents.beforeAssemblyReload -= Stop;
                AssemblyReloadEvents.beforeAssemblyReload += Stop;
                EditorApplication.quitting -= Stop;
                EditorApplication.quitting += Stop;
                return true;
            }
            error = "no free port in 8793-8812 (" + error + ")";
            return false;
        }

        public static void Stop()
        {
            var l = _listener;
            _listener = null;
            try { l?.Stop(); l?.Close(); } catch { }
        }

        /// <summary>An --mcp-config file for Claude Code (and any client using the same mcpServers shape).</summary>
        public static string WriteClientConfig(string dir)
        {
            Directory.CreateDirectory(dir);
            var path = Path.Combine(dir, "unity-mcp.json");
            var cfg = new Dictionary<string, object>
            {
                ["mcpServers"] = new Dictionary<string, object>
                {
                    [ServerName] = new Dictionary<string, object>
                    {
                        ["type"] = "http",
                        ["url"] = Url,
                        ["headers"] = new Dictionary<string, object> { ["Authorization"] = "Bearer " + Token },
                    },
                },
            };
            File.WriteAllText(path, Json.Write(cfg));
            return path;
        }

        static void Loop(object o)
        {
            var l = (HttpListener)o;
            while (l.IsListening)
            {
                HttpListenerContext ctx;
                try { ctx = l.GetContext(); }
                catch { break; }
                ThreadPool.QueueUserWorkItem(_ => Handle(ctx));
            }
        }

        static void Handle(HttpListenerContext ctx)
        {
            var req = ctx.Request;
            var res = ctx.Response;
            try
            {
                if (req.Headers["Authorization"] != "Bearer " + Token) { Reply(res, 401, null); return; }
                if (req.HttpMethod == "DELETE") { Reply(res, 200, null); return; }
                if (req.HttpMethod != "POST") { Reply(res, 405, null); return; }   // no server-to-client stream
                string body;
                using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) body = r.ReadToEnd();
                var parsed = Json.Parse(body);
                if (parsed is List<object> batch)
                {
                    var outs = batch.OfType<Dictionary<string, object>>().Select(Dispatch).Where(x => x != null).Cast<object>().ToList();
                    if (outs.Count == 0) Reply(res, 202, null); else Reply(res, 200, Json.Write(outs));
                }
                else if (parsed is Dictionary<string, object> one)
                {
                    var o = Dispatch(one);
                    if (o == null) Reply(res, 202, null); else Reply(res, 200, Json.Write(o));
                }
                else Reply(res, 400, null);
            }
            catch (Exception e)
            {
                try { Reply(res, 500, Json.Write(new Dictionary<string, object> { ["error"] = e.Message })); } catch { }
            }
        }

        static void Reply(HttpListenerResponse res, int code, string json)
        {
            res.StatusCode = code;
            if (json != null)
            {
                var bytes = Encoding.UTF8.GetBytes(json);
                res.ContentType = "application/json";
                res.ContentLength64 = bytes.Length;
                res.OutputStream.Write(bytes, 0, bytes.Length);
            }
            res.Close();
        }

        /// <summary>One JSON-RPC message in, its response out (null for notifications).</summary>
        static Dictionary<string, object> Dispatch(Dictionary<string, object> m)
        {
            var method = Json.GetStr(m, "method", "");
            if (!m.TryGetValue("id", out var id) || id == null) return null;   // notification
            var p = m.TryGetValue("params", out var po) ? po as Dictionary<string, object> : null;
            try
            {
                object result;
                switch (method)
                {
                    case "initialize":
                        result = new Dictionary<string, object>
                        {
                            ["protocolVersion"] = Json.GetStr(p, "protocolVersion", "2025-06-18"),
                            ["capabilities"] = new Dictionary<string, object> { ["tools"] = new Dictionary<string, object>() },
                            ["serverInfo"] = new Dictionary<string, object> { ["name"] = ServerName, ["version"] = "1.0.0" },
                            ["instructions"] = LocalAgent.ToolBrief,
                        };
                        break;
                    case "ping":
                        result = new Dictionary<string, object>();
                        break;
                    case "tools/list":
                        result = new Dictionary<string, object> { ["tools"] = ToolList() };
                        break;
                    case "tools/call":
                    {
                        var name = Json.GetStr(p, "name", "");
                        var args = p != null && p.TryGetValue("arguments", out var a) ? a as Dictionary<string, object> : null;
                        var r = LocalAgent.CallToolForClient(name, args ?? new Dictionary<string, object>());
                        var content = new List<object> { new Dictionary<string, object> { ["type"] = "text", ["text"] = r.Text ?? "" } };
                        if (!string.IsNullOrEmpty(r.ImageDataUri))
                        {
                            var comma = r.ImageDataUri.IndexOf(',');
                            var mime = r.ImageDataUri.Substring(5, r.ImageDataUri.IndexOf(';') - 5);
                            content.Add(new Dictionary<string, object> { ["type"] = "image", ["data"] = r.ImageDataUri.Substring(comma + 1), ["mimeType"] = mime });
                        }
                        result = new Dictionary<string, object> { ["content"] = content, ["isError"] = !r.Ok };
                        break;
                    }
                    default:
                        return Error(id, -32601, "method not found: " + method);
                }
                return new Dictionary<string, object> { ["jsonrpc"] = "2.0", ["id"] = id, ["result"] = result };
            }
            catch (Exception e)
            {
                return Error(id, -32603, e.Message);
            }
        }

        static Dictionary<string, object> Error(object id, int code, string msg) => new Dictionary<string, object>
        {
            ["jsonrpc"] = "2.0", ["id"] = id,
            ["error"] = new Dictionary<string, object> { ["code"] = code, ["message"] = msg },
        };

        /// <summary>LocalTools' OpenAI-style schemas as MCP tools.</summary>
        static List<object> ToolList() =>
            LocalTools.Schemas().OfType<Dictionary<string, object>>()
                .Select(t => t["function"] as Dictionary<string, object>)
                .Where(f => f != null)
                .Select(f => (object)new Dictionary<string, object>
                {
                    ["name"] = Json.GetStr(f, "name", ""),
                    ["description"] = Json.GetStr(f, "description", ""),
                    ["inputSchema"] = f.TryGetValue("parameters", out var ps) ? ps : new Dictionary<string, object> { ["type"] = "object" },
                })
                .ToList();
    }
}
