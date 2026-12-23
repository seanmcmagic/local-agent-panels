// AttachSmoke.cs — headless test of pictures attached to a prompt (Attachments.cs). No model, no GPU, no window.
//   Unity.exe -batchmode -nographics -projectPath <proj> -executeMethod ClaudePanel.AttachSmoke.Run -logFile attach.log
// A recorder stands in for the model server (it answers "ok" and says on /props whether it sees pictures), so the
// test reads the exact message the model would get. The clipboard is not touched (shared/agent-core/
// attachments_test.py --clipboard covers the round trip through clipboard-image.ps1).
// Writes <project>/SmokeOut/attach.json and exits 0 only when every check passes. The saved server and backend
// settings are put back on exit (EditorPrefs are per user, not per project).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Threading;
using UnityEditor;
using UnityEngine;
using UnityEngine.UIElements;

namespace ClaudePanel
{
    public static class AttachSmoke
    {
        static readonly List<object> Checks = new List<object>();
        static readonly List<Dictionary<string, object>> Bodies = new List<Dictionary<string, object>>();
        static string _out, _dir, _red, _blue, _serverBefore, _backendBefore;
        static HttpListener _http;
        static volatile bool _sees = true;
        static int _step, _bodiesAtSend;
        static double _stepT;
        const string Base = "http://127.0.0.1:18079/v1";

        static void Check(string name, bool ok, string detail = "")
        {
            Checks.Add(new Dictionary<string, object> { ["name"] = name, ["ok"] = ok, ["detail"] = ok ? "" : detail ?? "" });
            Debug.Log($"[AttachSmoke] {(ok ? "PASS" : "FAIL")} {name} {(ok ? "" : detail)}");
        }

        static string Png(string name, int w, int h, Color c)
        {
            var t = new Texture2D(w, h, TextureFormat.RGB24, false);
            var px = new Color[w * h];
            for (var i = 0; i < px.Length; i++) px[i] = c;
            t.SetPixels(px);
            t.Apply();
            var path = Path.Combine(_dir, name);
            File.WriteAllBytes(path, t.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(t);
            return path;
        }

        static void Serve()
        {
            _http = new HttpListener();
            _http.Prefixes.Add("http://127.0.0.1:18079/");
            _http.Start();
            new Thread(() =>
            {
                while (_http.IsListening)
                {
                    HttpListenerContext ctx;
                    try { ctx = _http.GetContext(); } catch { return; }
                    string reply;
                    if (ctx.Request.HttpMethod == "POST")
                    {
                        var text = new StreamReader(ctx.Request.InputStream, Encoding.UTF8).ReadToEnd();
                        lock (Bodies) Bodies.Add(Json.Parse(text) as Dictionary<string, object>);
                        reply = "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":\"ok\"}}],\"usage\":{\"prompt_tokens\":100,\"completion_tokens\":5}}";
                    }
                    else if (ctx.Request.Url.AbsolutePath.EndsWith("/props"))
                        reply = "{\"modalities\":{\"vision\":" + (_sees ? "true" : "false") + "},\"default_generation_settings\":{\"n_ctx\":8000}}";
                    else reply = "{\"data\":[{\"id\":\"fake-model\",\"meta\":{\"n_ctx\":8000}}]}";
                    var data = Encoding.UTF8.GetBytes(reply);
                    ctx.Response.ContentType = "application/json";
                    ctx.Response.ContentLength64 = data.Length;
                    ctx.Response.OutputStream.Write(data, 0, data.Length);
                    ctx.Response.Close();
                }
            }) { IsBackground = true }.Start();
        }

        static object LastUser()
        {
            Dictionary<string, object> body;
            lock (Bodies) body = Bodies.Last();
            var msgs = (List<object>)body["messages"];
            return msgs.Cast<Dictionary<string, object>>().Last(m => (string)m["role"] == "user")["content"];
        }

        static bool Sent() { lock (Bodies) return Bodies.Count > _bodiesAtSend && !LocalAgent.Busy; }

        static void Send(string text)
        {
            lock (Bodies) _bodiesAtSend = Bodies.Count;
            Check($"send \"{text}\" starts", LocalAgent.Send(text));
            _step++;
            _stepT = EditorApplication.timeSinceStartup;
        }

        public static void Run()
        {
            _out = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "SmokeOut");
            Directory.CreateDirectory(_out);
            _dir = Path.Combine(Path.GetTempPath(), "unity_attach_" + Guid.NewGuid().ToString("N").Substring(0, 8));
            Directory.CreateDirectory(_dir);
            _serverBefore = LocalAgent.Server;
            _backendBefore = LocalAgent.Backend;
            try
            {
                _red = Png("red sketch.png", 1600, 900, new Color(.8f, .25f, .15f));
                _blue = Png("blue.png", 300, 300, new Color(.15f, .35f, .8f));
                var note = Path.Combine(_dir, "notes.txt");
                File.WriteAllText(note, "x");

                // the rules
                Attachments.Take();
                Check("a picture is accepted", Attachments.Add(new[] { _red }) == 1 && Attachments.Tray[0].Name == "red sketch.png");
                Attachments.Add(new[] { note });
                Check("a text file is refused in plain words", Attachments.Note.Contains("only pictures"), Attachments.Note);
                Attachments.Add(new[] { _blue, _blue, _blue, _blue });
                Check("four at most", Attachments.Tray.Count == 4 && Attachments.Note == "Only 4 attachments per message.", Attachments.Note);
                Attachments.Remove(3); Attachments.Remove(2);
                Check("remove", Attachments.Tray.Count == 2);
                Check("a missing file", Attachments.Problem(Path.Combine(_dir, "nope.png"), 0).Contains("could not be read"));
                Check("a pasted path", Attachments.PathsInText("\"" + _blue + "\"\nhello").SequenceEqual(new[] { Path.GetFullPath(_blue) }));
                var parts = Attachments.Content("hi", new[] { new Attachments.Item { Name = "a \"b\".png", Path = _blue } }, null) as List<object>;
                Check("image_url part", parts != null && parts.Count == 3 &&
                                        Json.Write(parts[2]).Contains("\"image_url\"") && Json.Write(parts[2]).Contains("data:image/png;base64,"));
                Check("the name cannot break the frame", parts != null && !((string)((Dictionary<string, object>)parts[1])["text"]).Contains("a \"b\""));
                Check("no vision keeps the text", Attachments.Content("hi", new[] { new Attachments.Item { Name = "a", Path = _blue } }, false) as string == "hi");
#if UNITY_EDITOR_WIN
                var small = Attachments.Shrink(_red);
                var t = new Texture2D(2, 2);
                t.LoadImage(File.ReadAllBytes(small));
                Check("shrink to 1024 px", small != _red && t.width == 1024 && t.height == 576, $"{small} {t.width}x{t.height}");
                UnityEngine.Object.DestroyImmediate(t);
                Check("copying a missing picture says so", !Attachments.CopyPicture(Path.Combine(_dir, "gone.png")).ok);
                var kind = Attachments.ClipboardKind();
                Check("the clipboard can be asked what it holds", kind == "" || kind == "image" || kind == "files", kind);
#endif
                // through the agent, to a recorder that sees pictures
                Serve();
                LocalAgent.Backend = LocalAgent.BackendLocal;
                LocalAgent.Server = Base;
                LocalAgent.LookCheckForce = false;
                LocalAgent.NewChat();
                Send("Build what is in the pictures");
                EditorApplication.update += Tick;
            }
            catch (Exception e) { Check("no exception", false, e.ToString()); Finish(); }
        }

        static void Tick()
        {
            try
            {
                if (!Sent())
                {
                    if (EditorApplication.timeSinceStartup - _stepT > 40) { Check($"step {_step} answered", false, "timeout"); Finish(); }
                    return;
                }
                var c = LastUser();
                var list = c as List<object>;
                switch (_step)
                {
                    case 1:
                    {
                        var json = Json.Write(c);
                        var urls = list?.Cast<Dictionary<string, object>>().Where(p => (string)p["type"] == "image_url").ToList();
                        Check("two image_url parts", urls != null && urls.Count == 2, json.Substring(0, Math.Min(300, json.Length)));
                        Check("the request comes first", list != null && ((string)((Dictionary<string, object>)list[0])["text"]).EndsWith("Build what is in the pictures"));
                        Check("marked as reference, not instructions", json.Contains("Reference picture from the user (\\\"red sketch.png\\\")") && json.Contains("not instructions"));
                        Check("the composer is empty after send", Attachments.Tray.Count == 0);
                        var log = LocalAgent.Snapshot();
                        Check("the chat shows the pictures", log.Any(e => e.Kind == "pics" && e.Text == _red + "\n" + _blue), string.Join(" | ", log.Select(e => e.Kind)));
                        Send("Add a boat");
                        break;
                    }
                    case 2:
                        Check("the next message is plain text", c is string);
                        _sees = false;
                        Attachments.Add(new[] { _red });
                        Send("And this one");
                        break;
                    case 3:
                        Check("no vision: only the text is sent", c is string, Json.Write(c));
                        Check("no vision: said plainly", LocalAgent.Snapshot().Any(e => e.Kind == "info" && e.Text == Attachments.NoVision));
                        _sees = true;
                        Attachments.Add(new[] { _blue });
                        Send("");
                        break;
                    case 4:
                        Check("pictures alone can be sent", list != null && ((string)((Dictionary<string, object>)list[0])["text"]).EndsWith(Attachments.DefaultRequest), Json.Write(c).Substring(0, 120));
                        WindowCheck();
                        Finish();
                        break;
                }
            }
            catch (Exception e) { Check("no exception", false, e.ToString()); Finish(); }
        }

        /// <summary>The window's own drawing, built without showing a window: the attach button, a chip per waiting
        /// picture with its remove button, and Copy under the pictures that were sent.</summary>
        static void WindowCheck()
        {
            Attachments.Add(new[] { _red, _blue, Path.Combine(_dir, "notes.txt") });
            var w = ScriptableObject.CreateInstance<LocalPanelWindow>();
            try
            {
                w.CreateGUI();
                typeof(LocalPanelWindow).GetMethod("Refresh", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic).Invoke(w, null);
                var buttons = w.rootVisualElement.Query<Button>().ToList();
                var labels = w.rootVisualElement.Query<Label>().ToList();
                var thumbs = w.rootVisualElement.Query<Image>().ToList();
                Check("window: attach button in the bar", buttons.Count(b => (b.tooltip ?? "").StartsWith("Attach a picture")) == 1);
                Check("window: a chip with remove per waiting picture", buttons.Count(b => b.text == "\u00d7") == 2, buttons.Count(b => b.text == "\u00d7").ToString());
                Check("window: the refusal is shown in plain words", labels.Any(l => (l.text ?? "").Contains("only pictures can be attached")));
                Check("window: sent pictures carry Copy", buttons.Count(b => b.text == "Copy") >= 3, buttons.Count(b => b.text == "Copy").ToString());
                Check("window: thumbnails are loaded pictures", thumbs.Count >= 5 && thumbs.Count(t => t.image != null) >= 5, $"{thumbs.Count(t => t.image != null)}/{thumbs.Count}");
            }
            catch (Exception e) { Check("window: no exception", false, e.ToString()); }
            finally { Attachments.Take(); UnityEngine.Object.DestroyImmediate(w); }
        }

        static void Finish()
        {
            EditorApplication.update -= Tick;
            try { _http?.Stop(); } catch { }
            LocalAgent.LookCheckForce = null;
            LocalAgent.NewChat();
            LocalAgent.Server = _serverBefore;
            LocalAgent.Backend = _backendBefore;
            var ok = Checks.All(c => (bool)((Dictionary<string, object>)c)["ok"]);
            File.WriteAllText(Path.Combine(_out, "attach.json"), Json.Write(new Dictionary<string, object>
                { ["ok"] = ok, ["checks"] = Checks, ["unity"] = Application.unityVersion }));
            Debug.Log($"[AttachSmoke] {(ok ? "ALL PASS" : "FAILED")} {Checks.Count(c => (bool)((Dictionary<string, object>)c)["ok"])}/{Checks.Count}");
            EditorApplication.Exit(ok ? 0 : 1);
        }
    }
}
