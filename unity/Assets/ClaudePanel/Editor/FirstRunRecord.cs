// FirstRunRecord.cs — records the first-run walkthrough of the Unity panel with no window and no model.
//   set MCP_DETECT=http://127.0.0.1:9/v1
//   Unity.exe -batchmode -projectPath <proj> -executeMethod ClaudePanel.FirstRunRecord.Run -logFile rec.log
// The real LocalPanelWindow UI tree is drawn into an off-screen runtime panel (a RenderTexture), the technique of
// the Unity session's LocalPanelShots, so the chat column is the panel's own pixels. The right half is the demo
// camera's render of the scene, a stand-in for the Scene view (which needs a window). Timeline as in the three.js
// and Blender recordings: setup screen -> scroll -> Try it without a model -> New chat -> a stand-in server starts on
// LM Studio's port -> Check again connects. Writes <project>/FirstRunRec/ (frames, frames.txt for ffmpeg's concat
// demuxer, setup/demo/connected PNGs). Needs a ThemeStyleSheet asset in the project (any; the first found is used).
// Two differences from the docked window, both from the runtime panel: the font is the OS UI font (Segoe UI) and
// the scrollbar is hidden.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.UIElements;

namespace ClaudePanel
{
    public static class FirstRunRecord
    {
        const int W = 400, H = 900, RW = 900;
        const string Dead = "http://127.0.0.1:9/v1";
        static readonly BindingFlags Any = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance;
        static RenderTexture _rt, _scene;
        static LocalPanelWindow _win;
        static VisualElement _root, _cursor;
        static string _out, _serverBefore;
        static readonly List<(string chat, string scene, double t)> Frames = new List<(string, string, double)>();
        static readonly List<string> Notes = new List<string>();
        static int _step, _sceneN;
        static double _t0, _stepT, _lastFrame, _cursorT = -9;
        static string _sceneSig = "", _scenePng;
        static FirstRun.DemoServer _stand;

        public static void Run()
        {
            try
            {
                _out = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "FirstRunRec");
                if (Directory.Exists(_out)) Directory.Delete(_out, true);
                Directory.CreateDirectory(Path.Combine(_out, "frames"));
                _serverBefore = LocalAgent.Server;
                Environment.SetEnvironmentVariable("MCP_DETECT", Dead);
                LocalAgent.Backend = LocalAgent.BackendLocal;
                LocalAgent.Server = Dead;
                EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                _rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32); _rt.Create();
                _scene = new RenderTexture(RW, H, 24, RenderTextureFormat.ARGB32); _scene.Create();
                var ps = ScriptableObject.CreateInstance<PanelSettings>();
                ps.targetTexture = _rt;
                ps.scaleMode = PanelScaleMode.ConstantPixelSize;
                ps.clearColor = true;
                ps.colorClearValue = Color.black;
                var tss = AssetDatabase.FindAssets("t:ThemeStyleSheet").Select(AssetDatabase.GUIDToAssetPath).FirstOrDefault();
                ps.themeStyleSheet = tss != null ? AssetDatabase.LoadAssetAtPath<ThemeStyleSheet>(tss) : null;
                var go = new GameObject("__firstrun_rec") { hideFlags = HideFlags.HideAndDontSave };
                var doc = go.AddComponent<UIDocument>();
                doc.panelSettings = ps;
                _win = ScriptableObject.CreateInstance<LocalPanelWindow>();
                _win.CreateGUI();
                _root = _win.rootVisualElement;
                _root.style.position = Position.Absolute;
                _root.style.left = 0; _root.style.top = 0; _root.style.width = W; _root.style.height = H;
                // A runtime panel has no default font (the Editor's comes from the Editor theme): use the OS UI font.
                var font = Font.CreateDynamicFontFromOSFont(new[] { "Segoe UI", "Arial" }, 13);
                _root.style.unityFontDefinition = FontDefinition.FromFont(font);
                doc.rootVisualElement.Add(_root);
                _cursor = new VisualElement { pickingMode = PickingMode.Ignore, style = { position = Position.Absolute, width = 22, height = 22, display = DisplayStyle.None } };
                foreach (var side in new Action<StyleFloat>[] { v => _cursor.style.borderTopLeftRadius = v.value, v => _cursor.style.borderTopRightRadius = v.value, v => _cursor.style.borderBottomLeftRadius = v.value, v => _cursor.style.borderBottomRightRadius = v.value }) side(11);
                _cursor.style.borderTopWidth = _cursor.style.borderBottomWidth = _cursor.style.borderLeftWidth = _cursor.style.borderRightWidth = 2;
                _cursor.style.borderTopColor = _cursor.style.borderBottomColor = _cursor.style.borderLeftColor = _cursor.style.borderRightColor = Color.white;
                _cursor.style.backgroundColor = new Color(0.22f, 0.52f, 0.93f, 0.55f);
                doc.rootVisualElement.Add(_cursor);
                FirstRun.Load();
                LocalAgent.NewChat();
                LocalAgent.CheckOnline();
                _t0 = _stepT = EditorApplication.timeSinceStartup;
                EditorApplication.update += Tick;
            }
            catch (Exception e) { Debug.LogError("[FirstRunRecord] setup " + e); EditorApplication.Exit(4); }
        }

        static double Now => EditorApplication.timeSinceStartup;
        static bool Waited(double s) => Now - _stepT > s;
        static void Next() { _step++; _stepT = Now; }

        static void Repaint()
        {
            var u = typeof(UIDocument).Assembly.GetType("UnityEngine.UIElements.UIElementsRuntimeUtility");
            foreach (var name in new[] { "UpdatePanels", "RepaintPanels", "RepaintOffscreenPanels", "RenderOffscreenPanels" })
            {
                var m = u?.GetMethod(name, Any);
                if (m == null) continue;
                try { m.Invoke(null, m.GetParameters().Length == 1 ? new object[] { false } : new object[0]); } catch { }
            }
        }

        static string SavePng(RenderTexture rt, int w, string path)
        {
            var prev = RenderTexture.active;
            RenderTexture.active = rt;
            var tex = new Texture2D(w, H, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, w, H), 0, 0);
            tex.Apply();
            RenderTexture.active = prev;
            File.WriteAllBytes(path, tex.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(tex);
            return path;
        }

        /// <summary>The demo camera's view (or an empty dark frame), re-rendered when the scene's objects change.</summary>
        static string ScenePng()
        {
            var objs = UnityEngine.Object.FindObjectsByType<Transform>(FindObjectsInactive.Exclude, FindObjectsSortMode.None)
                .Where(t => (t.hideFlags & HideFlags.HideAndDontSave) == 0).Select(t => t.name).OrderBy(n => n).ToList();
            var sig = string.Join(",", objs);
            if (sig == _sceneSig && _scenePng != null) return _scenePng;
            _sceneSig = sig;
            var cam = GameObject.Find("demo_camera")?.GetComponent<Camera>();
            var tmp = cam == null ? new GameObject("__rec_cam") { hideFlags = HideFlags.HideAndDontSave }.AddComponent<Camera>() : null;
            var c = cam ?? tmp;
            if (tmp != null) { tmp.transform.position = new Vector3(2.4f, 1.7f, -2.4f); tmp.transform.LookAt(new Vector3(0, 0.6f, 0)); }
            var keepT = c.targetTexture; var keepFlags = c.clearFlags; var keepBg = c.backgroundColor;
            c.targetTexture = _scene;
            c.clearFlags = CameraClearFlags.SolidColor;
            c.backgroundColor = new Color(0.14f, 0.14f, 0.15f);
            c.aspect = (float)RW / H;
            c.Render();
            c.targetTexture = keepT; c.clearFlags = keepFlags; c.backgroundColor = keepBg;
            if (tmp != null) UnityEngine.Object.DestroyImmediate(tmp.gameObject);
            _scenePng = SavePng(_scene, RW, Path.Combine(_out, "frames", $"scene_{++_sceneN:000}.png"));
            return _scenePng;
        }

        static void Frame()
        {
            if (Now - _lastFrame < 0.1) return;
            _lastFrame = Now;
            var age = Now - _cursorT;
            _cursor.style.display = age < 1.4 ? DisplayStyle.Flex : DisplayStyle.None;
            _cursor.style.opacity = (float)Math.Max(0.35, 1 - age / 1.4);
            Repaint();
            var chat = SavePng(_rt, W, Path.Combine(_out, "frames", $"chat_{Frames.Count:00000}.png"));
            Frames.Add((chat, ScenePng(), Now));
        }

        static void Still(string name)
        {
            var f = Frames.Last();
            File.Copy(f.chat, Path.Combine(_out, name + "_chat.png"), true);
            File.Copy(f.scene, Path.Combine(_out, name + "_scene.png"), true);
        }

        /// <summary>Point the visible cursor at the first button whose text contains `label`, then click it.</summary>
        static bool Click(string label)
        {
            var b = _root.Query<Button>().ToList().FirstOrDefault(x => (x.text ?? "").Contains(label) || x.Query<Label>().ToList().Any(l => (l.text ?? "").Contains(label)));
            if (b == null) { Notes.Add("no button " + label); return false; }
            var r = b.worldBound;
            _cursor.style.left = r.x + Math.Min(40, r.width / 2) - 11;
            _cursor.style.top = r.y + r.height / 2 - 11;
            _cursorT = Now;
            using (var e = NavigationSubmitEvent.GetPooled()) { e.target = b; b.SendEvent(e); }
            return true;
        }

        static void Refresh() => typeof(LocalPanelWindow).GetMethod("Refresh", Any).Invoke(_win, null);

        static void Tick()
        {
            try
            {
                Refresh();
                // the runtime theme's scrollbar is the light game-UI one, not the Editor's: hide it in the video
                _root.Query<ScrollView>().ForEach(v => v.verticalScrollerVisibility = ScrollerVisibility.Hidden);
                Frame();
                if (Now - _t0 > 200) { Notes.Add("watchdog"); Finish(3); return; }
                switch (_step)
                {
                    case 0: if (FirstRun.Setup && !FirstRun.Detecting && Waited(1)) Next(); break;
                    case 1: if (Waited(3.5)) { Still("setup"); Next(); } break;
                    case 2:   // scroll down through the rows, then back to the top
                    {
                        var sv = _root.Q<ScrollView>();
                        if (sv != null) sv.scrollOffset = new Vector2(0, (float)Math.Min(400, (Now - _stepT) * 160));
                        if (Waited(3)) { if (sv != null) sv.scrollOffset = new Vector2(0, 9999); Next(); }
                        break;
                    }
                    case 3: if (Waited(1.2)) { if (!Click(AgentCore.T("firstrun_demo"))) Finish(5); Next(); } break;
                    case 4: if (Waited(1.5) && !LocalAgent.Busy) Next(); break;
                    case 5: if (Waited(3.5)) { Still("demo"); Notes.Add("demo objects: " + _sceneSig); Next(); } break;
                    case 6:
                        if (Waited(0.5))
                        {
                            // New chat: the header's + button (an icon button, no label) -> call it as the button does
                            LocalAgent.NewChat();
                            foreach (var n in new[] { "floor", "table_top", "leg_lb", "leg_rb", "leg_lf", "leg_rf", "mug", "sun" })
                                if (GameObject.Find(n) is GameObject g) UnityEngine.Object.DestroyImmediate(g);
                            Next();
                        }
                        break;
                    case 7:
                        if (FirstRun.Setup && LocalAgent.Online == false && !LocalAgent.InDemo && Waited(2))
                        {
                            _stand = new FirstRun.DemoServer("unity") { ModelId = "standin" };
                            Environment.SetEnvironmentVariable("MCP_DETECT", _stand.Start(1234));   // LM Studio's port
                            Next();
                        }
                        break;
                    case 8: if (Waited(0.8) && !FirstRun.Detecting) { Refresh(); if (!Click(AgentCore.T("firstrun_check"))) Finish(5); Next(); } break;
                    case 9: if (LocalAgent.Online == true && !FirstRun.Setup && Waited(1)) Next(); break;
                    case 10: if (Waited(3.5)) { Still("connected"); Notes.Add("found: " + FirstRun.Found); Finish(0); } break;
                }
            }
            catch (Exception e) { Notes.Add(e.ToString()); Finish(4); }
        }

        static void Finish(int code)
        {
            EditorApplication.update -= Tick;
            _stand?.Stop();
            LocalAgent.EndDemo();
            LocalAgent.Server = _serverBefore;
            var lines = new List<string>();
            for (int i = 0; i < Frames.Count; i++)
            {
                var d = i + 1 < Frames.Count ? Math.Max(0.02, Frames[i + 1].t - Frames[i].t) : 1.0;
                lines.Add($"{Frames[i].chat.Replace('\\', '/')}|{Frames[i].scene.Replace('\\', '/')}|{d:F3}");
            }
            File.WriteAllLines(Path.Combine(_out, "frames.txt"), lines);
            Notes.Add($"frames {Frames.Count}, seconds {(Frames.Count > 0 ? Frames.Last().t - Frames[0].t : 0):F1}");
            File.WriteAllLines(Path.Combine(_out, "notes.txt"), Notes);
            EditorApplication.Exit(code);
        }
    }
}
