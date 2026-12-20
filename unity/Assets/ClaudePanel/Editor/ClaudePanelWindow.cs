// ClaudePanelWindow.cs — Window > Claude Panel.
//
// Chat with a UNITY-SCOPED agent. The bridge spawns it with host="unity", so it
// holds the unity_* tools and this project's brief (ARCHITECTURE_RULES.md is LAW)
// rather than the browser or Blender toolset.
//
// IMGUI rather than UI Toolkit on purpose: this is one file, no .uxml/.uss to
// keep in sync, and it behaves identically across editor versions. The window
// is a tool, not a product surface.

using System;
using System.Collections.Generic;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Networking;

namespace ClaudePanel
{
    public class ClaudePanelWindow : EditorWindow
    {
        [MenuItem("Window/Claude Panel")]
        public static void Open()
        {
            var w = PanelDock.OpenLeft<ClaudePanelWindow>("Claude");
            w.minSize = new Vector2(320, 400);
            w.Show();
        }

        struct Line { public string Role, Text; }

        // Static so the conversation survives the domain reload that every
        // recompile causes — otherwise asking Claude to write a script wipes the
        // record of having asked.
        static readonly List<Line> Log = new List<Line>();
        static bool _thinking;
        static string _partial = "";

        string _input = "";
        Vector2 _scroll;
        UnityWebRequest _chat;

        void OnEnable()
        {
            ClaudeBridge.Changed += Repaint;
            EditorApplication.update += Pump;
        }

        void OnDisable()
        {
            ClaudeBridge.Changed -= Repaint;
            EditorApplication.update -= Pump;
        }

        // The /chat reply is newline-delimited JSON streamed as it happens, so
        // tool calls appear while the agent works instead of after a long
        // silence. UnityWebRequest gives us the buffer as it fills.
        int _consumed;

        void Pump()
        {
            if (_chat == null) return;
            var text = _chat.downloadHandler != null ? _chat.downloadHandler.text : null;
            if (!string.IsNullOrEmpty(text) && text.Length > _consumed)
            {
                var chunk = text.Substring(_consumed);
                _consumed = text.Length;
                _partial += chunk;
                int nl;
                while ((nl = _partial.IndexOf('\n')) >= 0)
                {
                    var line = _partial.Substring(0, nl);
                    _partial = _partial.Substring(nl + 1);
                    Consume(line);
                }
                Repaint();
            }
            if (_chat.isDone)
            {
                if (_chat.result != UnityWebRequest.Result.Success)
                    Add("error", _chat.error + " — is the bridge running on " + ClaudeBridge.Url + "?");
                _chat.Dispose();
                _chat = null;
                _thinking = false;
                Repaint();
            }
        }

        void Consume(string line)
        {
            line = line.Trim();
            if (line.Length == 0) return;
            if (!(Json.Parse(line) is Dictionary<string, object> ev)) return;
            var type = Json.GetStr(ev, "type", "");
            if (type == "assistant")
            {
                if (!(ev.TryGetValue("message", out var m) && m is Dictionary<string, object> msg)) return;
                if (!(msg.TryGetValue("content", out var c) && c is List<object> parts)) return;
                foreach (var p in parts)
                {
                    if (!(p is Dictionary<string, object> part)) continue;
                    var pt = Json.GetStr(part, "type", "");
                    if (pt == "text")
                    {
                        var t = Json.GetStr(part, "text", "").Trim();
                        if (t.Length > 0) Add("claude", t);
                    }
                    else if (pt == "tool_use")
                    {
                        Add("tool", "· " + Json.GetStr(part, "name", "?")
                            .Replace("mcp__web-rig__", ""));
                    }
                }
            }
            else if (type == "stderr")
            {
                var t = Json.GetStr(ev, "text", "").Trim();
                if (t.Length > 0) Add("error", ClaudeBridge.Trim(t, 200));
            }
            else if (type == "fatal") Add("error", Json.GetStr(ev, "text", "fatal"));
        }

        static void Add(string role, string text)
        {
            Log.Add(new Line { Role = role, Text = text });
            if (Log.Count > 60) Log.RemoveRange(0, Log.Count - 60);
        }

        void Send(string text)
        {
            if (string.IsNullOrEmpty(text) || _thinking) return;
            Add("you", text);
            _thinking = true;
            _partial = "";
            _consumed = 0;

            var body = "{\"host\":\"unity\",\"message\":" + Json.Str(text) + "}";
            _chat = new UnityWebRequest(ClaudeBridge.Url + "/chat", "POST")
            {
                uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(body)),
                downloadHandler = new DownloadHandlerBuffer(),
                timeout = 0,   // the agent can legitimately think for minutes
            };
            _chat.SetRequestHeader("content-type", "application/json");
            _chat.SendWebRequest();
        }

        // ------------------------------------------------------------------ UI

        static readonly (string label, string prompt)[] Chips =
        {
            ("What's in this scene?",
                "Call unity_scene_info and unity_screenshot, then tell me what is actually in the open " +
                "scene, what state it is in, and anything that looks wrong or unfinished."),
            ("Any errors?",
                "Call unity_console and report the exact error and warning counts. If anything is " +
                "non-zero, quote the first few and tell me what is causing them."),
            ("Import from Blender",
                "Import the newest FBX or GLB from the shared exchange folder - characters/ under " +
                "$CLAUDE_EXCHANGE, default ~/ClaudeExchange - " +
                "using unity_import_asset with instantiate:true, then screenshot the scene so I can see it. " +
                "Report the tri count and whether the scale looks right for Unity metres."),
            ("Check the rules",
                "If this project has an ARCHITECTURE_RULES.md or CONTRIBUTING.md at its root, read it and tell me which of its rules " +
                "the current Assets tree is violating right now. Cite the rule number and the offending file."),
        };

        void OnGUI()
        {
            // -- status -------------------------------------------------------
            using (new EditorGUILayout.HorizontalScope(EditorStyles.toolbar))
            {
                var ok = ClaudeBridge.Connected;
                GUILayout.Label(ok ? "● bridge connected" : "○ " + ClaudeBridge.Status,
                    ok ? EditorStyles.miniLabel : EditorStyles.miniBoldLabel);
                GUILayout.FlexibleSpace();
                var en = GUILayout.Toggle(ClaudeBridge.Enabled, "listen", EditorStyles.toolbarButton);
                if (en != ClaudeBridge.Enabled) ClaudeBridge.Enabled = en;
                if (GUILayout.Button("clear", EditorStyles.toolbarButton)) Log.Clear();
                if (GUILayout.Button(new GUIContent("local", "Open the local-model panel (Qwen on Strata, no Claude CLI)"),
                        EditorStyles.toolbarButton)) LocalPanelWindow.Open();
            }

            if (!ClaudeBridge.Connected)
                EditorGUILayout.HelpBox(
                    "The claude-web-rig bridge is not answering on " + ClaudeBridge.Url +
                    ".\nStart it, then this reconnects on its own.", MessageType.Warning);

            // -- conversation -------------------------------------------------
            _scroll = EditorGUILayout.BeginScrollView(_scroll);
            foreach (var l in Log)
            {
                var style = new GUIStyle(EditorStyles.wordWrappedLabel) { richText = false };
                switch (l.Role)
                {
                    case "you": style.fontStyle = FontStyle.Bold; break;
                    case "tool": style.normal.textColor = new Color(0.55f, 0.7f, 0.9f); break;
                    case "error": style.normal.textColor = new Color(0.95f, 0.5f, 0.45f); break;
                }
                EditorGUILayout.LabelField(l.Text, style);
                if (l.Role == "claude") GUILayout.Space(4);
            }
            if (_thinking) EditorGUILayout.LabelField("thinking…", EditorStyles.centeredGreyMiniLabel);
            EditorGUILayout.EndScrollView();

            // -- chips --------------------------------------------------------
            using (new EditorGUI.DisabledScope(_thinking || !ClaudeBridge.Connected))
            {
                foreach (var (label, prompt) in Chips)
                    if (GUILayout.Button(label, EditorStyles.miniButton)) Send(prompt);
            }

            // -- composer -----------------------------------------------------
            GUILayout.Space(4);
            using (new EditorGUILayout.HorizontalScope())
            {
                GUI.SetNextControlName("claude_input");
                _input = EditorGUILayout.TextField(_input);
                using (new EditorGUI.DisabledScope(_thinking || string.IsNullOrWhiteSpace(_input)))
                {
                    if (GUILayout.Button("Send", GUILayout.Width(60)))
                    {
                        Send(_input.Trim());
                        _input = "";
                        GUI.FocusControl(null);
                    }
                }
            }

            var e = Event.current;
            if (e.type == EventType.KeyDown && e.keyCode == KeyCode.Return &&
                GUI.GetNameOfFocusedControl() == "claude_input" &&
                !_thinking && !string.IsNullOrWhiteSpace(_input))
            {
                Send(_input.Trim());
                _input = "";
                GUI.FocusControl(null);
                e.Use();
            }
        }
    }
}
