// LocalPanelWindow.cs — Window > Unity Local MCP Panel.
//
// The ComfyUI MCP panel's layout, drawn with UI Toolkit in its zinc palette:
// title + status pill, a row of quick-action chips, the chat with tool-call ticks,
// and a composer showing the model name. All the work is in LocalAgent; this only draws.
// Styles are inline so the panel stays a drop-in folder with no .uss/.uxml to keep in sync.

using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.UIElements;

namespace ClaudePanel
{
    /// <summary>
    /// Chat panels open on the LEFT of the editor (Sean, 2026-12-18: "Chat panels should be on the left side
    /// of the software, not the right"). A fresh window docks as a tab beside the Hierarchy, which sits on the
    /// left in Unity's default layout. A window that is already open is only focused, so wherever the user
    /// moved it is kept (Unity's saved layout keeps that across restarts).
    /// </summary>
    internal static class PanelDock
    {
        public static T OpenLeft<T>(string title) where T : EditorWindow
        {
            if (EditorWindow.HasOpenInstances<T>()) return EditorWindow.GetWindow<T>(title);
            var hierarchy = typeof(EditorWindow).Assembly.GetType("UnityEditor.SceneHierarchyWindow");
            return hierarchy != null && Resources.FindObjectsOfTypeAll(hierarchy).Length > 0
                ? EditorWindow.GetWindow<T>(title, true, hierarchy)
                : EditorWindow.GetWindow<T>(title);   // no Hierarchy open: Unity's default (floating)
        }
    }

    public partial class LocalPanelWindow : EditorWindow
    {
        [MenuItem("Window/Unity Local MCP Panel")]
        public static void Open()
        {
            var w = PanelDock.OpenLeft<LocalPanelWindow>("Unity Local MCP Panel");
            w.minSize = new Vector2(320, 420);
            w.Show();
        }

        // ComfyUI agent panel palette: panel-styles.js mixes these from base #18181b, ink #fafafa, blue #3985ee.
        static readonly Color Bg = Hex("#18181b"), Surface = Hex("#232326"), Hover = Hex("#2c2c2f"), Line = Hex("#38383a"),
            ComposerLine = Hex("#52525b"), Text = Hex("#fafafa"), Text2 = Hex("#e4e4e7"), Muted = Hex("#b4b4b5"),
            Blue = Hex("#3985ee"), Tint = Hex("#1c2636"), SendBlue = Hex("#2563d9"), AccentInk = Hex("#86b4f3"),
            Good = Hex("#65c5a2"), Bad = Hex("#f58181"), Warn = Hex("#f7be6c"), ErrBg = Hex("#2c1f21");

        // PrimeIcons codepoints (the icon font the ComfyUI MCP panel draws with; shared table in panel-look-spec).
        const string PiSend = "\ue9ca", PiStop = "\ue9d2", PiPlus = "\ue90d", PiCog = "\ue94a", PiAngleDown = "\ue930",
            PiCheck = "\ue909", PiWarn = "\ue922", PiSparkles = "\uea31", PiArrowUpRight = "\ue9d4", PiList = "\ue967",
            PiPlusCircle = "\ue90e", PiArrows = "\ue9f0", PiPalette = "\ue995", PiMinusCircle = "\ue910", PiEye = "\ue966",
            PiInfo = "\ue924", PiBolt = "\ue9db", PiSun = "\ue9c8", PiSearch = "\ue908";

        // Composer buttons (icon, tooltip, prompt) — the quick actions live inside the chat bar (same three as Unreal).
        static readonly (string icon, string tip, string prompt)[] BarActions =
        {
            (PiList, "Scene: say what's here and what to improve", "Tell me what's in this scene and what you'd improve."),
            (PiEye, "Look at the scene", "Look at the scene and describe it."),
            (PiInfo, "Explain console errors", "Read the console. Report the error and warning counts and explain the first few errors."),
        };

        // Empty-state example cards (icon, prompt). As in ComfyUI, a click fills the composer rather than sending.
        static readonly (string icon, string text)[] Examples =
        {
            (PiSun, "Add a lit cube on a plane and look"),
            (PiPalette, "Give every mesh renderer one plain light-grey colour"),
            (PiSearch, "Tell me what's in this scene and what you'd improve"),
            (PiInfo, "Read the console and explain the first few errors"),
        };

        static readonly (string id, string label)[] Backends =
        {
            (LocalAgent.BackendLocal, "Local model"),
            (LocalAgent.BackendClaude, "Claude"),
        };

        static string BackendTip(string id) => id == LocalAgent.BackendClaude
            ? "Claude Code on your own subscription drives Unity through this editor's MCP tools. Runs in the cloud: no GPU use."
            : "The local OpenAI-compatible server (Strata / llama.cpp) set below. Nothing leaves this PC.";

        readonly Dictionary<string, Button> _backendChips = new Dictionary<string, Button>();
        readonly Dictionary<string, Button> _ctxChips = new Dictionary<string, Button>();
        VisualElement _profBox, _profLabel, _consentCard;
        Button _consentLink;
        TextField _serverField;
        string _profSig;
        VisualElement[] _localOnly = new VisualElement[0], _cloudOnly = new VisualElement[0];

        static Font _piFont;
        static bool _piLooked;

        /// <summary>The PrimeIcons font shipped beside this script (Fonts/primeicons.ttf), or null if it is missing.</summary>
        static Font PiFont()
        {
            if (_piLooked) return _piFont;
            _piLooked = true;
            var guid = AssetDatabase.FindAssets("primeicons t:Font").FirstOrDefault();
            if (guid != null) _piFont = AssetDatabase.LoadAssetAtPath<Font>(AssetDatabase.GUIDToAssetPath(guid));
            return _piFont;
        }

        /// <summary>A PrimeIcons glyph as a label; if the font is missing, a plain text stand-in.</summary>
        static Label Pi(string code, float size, Color color)
        {
            var l = new Label(code) { pickingMode = PickingMode.Ignore, style = { fontSize = size, color = color, unityTextAlign = TextAnchor.MiddleCenter, flexShrink = 0 } };
            var f = PiFont();
            if (f != null) l.style.unityFontDefinition = FontDefinition.FromFont(f);
            else l.text = Fallback(code);
            return l;
        }

        static string Fallback(string code) =>
            code == PiSend ? "↑" : code == PiStop ? "■" : code == PiPlus ? "+" : code == PiCog ? "⚙" : code == PiAngleDown ? "▾" :
            code == PiCheck ? "✓" : code == PiWarn ? "!" : code == PiArrowUpRight ? "↗" : "•";

        /// <summary>Tool row icon, by tool name (or by the summary's first word for rows saved before names were kept).</summary>
        static string ToolIcon(LocalAgent.Entry e)
        {
            var t = e.Tool ?? "";
            var x = e.Text ?? "";
            if (t == "get_scene" || x.StartsWith("Read the scene")) return PiList;
            if (t == "look" || x.StartsWith("Looked")) return PiEye;
            if (t == "read_console" || x.StartsWith("Read the console") || x.StartsWith("Console")) return PiInfo;
            if (t == "run_csharp" || t == "menu_item" || x.StartsWith("Ran")) return PiBolt;
            if (x.StartsWith("Deleted")) return PiMinusCircle;
            if (t == "create_object" || x.StartsWith("Created")) return PiPlusCircle;
            if (x.Contains("colour") || x.Contains("color")) return PiPalette;
            if (t == "modify_object" || x.StartsWith("Modified")) return PiArrows;
            return PiBolt;
        }

        Label _pill, _working, _modelName, _modelDim, _ctx;
        VisualElement _pillBox, _chip;
        VisualElement _pillDot, _settings, _composer, _ring;
        ScrollView _chat;
        TextField _input;
        Button _send;
        Label _sendIcon;
        int _drawn = -1;
        string _drawnModel;
        float _ringPct;

        void OnEnable() => LocalAgent.Changed += Refresh;
        void OnDisable() => LocalAgent.Changed -= Refresh;

        public void CreateGUI()
        {
            var root = rootVisualElement;
            root.style.backgroundColor = Bg;
            root.style.fontSize = 13;

            // -- header: brand + status pill + actions ----------------------------------
            var head = Row();
            head.style.paddingLeft = head.style.paddingRight = 12;
            head.style.paddingTop = 9; head.style.paddingBottom = 7;
            head.style.borderBottomWidth = 1; head.style.borderBottomColor = Line;
            head.style.flexShrink = 0;   // a tall setup screen must scroll under the header, never squash it
            // "Unity Local MCP Panel", styled like the other panels: the product word in the accent colour
            var title = new Label("Unity") { style = { color = Text, unityFontStyleAndWeight = FontStyle.Bold, fontSize = 15 } };
            var sub = new Label("Local") { style = { color = AccentInk, fontSize = 15, unityFontStyleAndWeight = FontStyle.Bold, marginLeft = 4 } };
            var tail = new Label("MCP Panel") { style = { color = Text, fontSize = 15, unityFontStyleAndWeight = FontStyle.Bold, marginLeft = 4, flexShrink = 0 } };
            head.Add(title);
            head.Add(sub);
            head.Add(tail);
            // a narrow column drops "MCP Panel" rather than pushing the status pill off the edge (as Blender does)
            head.RegisterCallback<GeometryChangedEvent>(e => tail.style.display = e.newRect.width < 330 ? DisplayStyle.None : DisplayStyle.Flex);
            head.Add(new VisualElement { style = { flexGrow = 1 } });
            var pill = new Button(ToggleSettings) { tooltip = "Connection and settings" };   // as in ComfyUI, the pill IS the settings button
            Plain(pill);
            pill.style.flexDirection = FlexDirection.Row;
            pill.style.alignItems = Align.Center;
            _pillBox = pill;
            pill.style.flexShrink = 0;
            Round(pill, 6);
            pill.style.backgroundColor = Surface;
            pill.style.height = 26;
            pill.style.paddingLeft = 8; pill.style.paddingRight = 8;
            _pillDot = new VisualElement { style = { width = 7, height = 7, marginRight = 6 } };
            Round(_pillDot, 4);
            _pill = new Label("checking…") { style = { color = Muted, fontSize = 12 } };
            pill.Add(_pillDot);
            pill.Add(_pill);
            var cog = Pi(PiCog, 12, Muted);
            cog.style.marginLeft = 6;
            pill.Add(cog);
            Hoverable(pill, cog, Surface);
            head.Add(pill);
            head.Add(IconButton(PiPlus, "New chat", () => { LocalAgent.NewChat(); _drawn = -1; Refresh(); }));
            root.Add(head);

            // -- settings (hidden) ----------------------------------------------------
            _settings = new VisualElement { style = { display = DisplayStyle.None, flexShrink = 0, marginLeft = 12, marginRight = 12, marginTop = 8 } };
            Card(_settings, Surface, Line, 10);
            // Agent backend chips, as in the ComfyUI panel: the local model, or a cloud agent on the user's
            // own subscription that drives the same Unity tools over MCP (no GPU use).
            _settings.Add(new Label("Agent backend") { style = { color = Muted, fontSize = 11, marginBottom = 4 } });
            var chipsRow = Row();
            chipsRow.style.flexWrap = Wrap.Wrap;
            chipsRow.style.marginBottom = 6;
            foreach (var (id, label) in Backends)
            {
                var c = new Button(() => PickBackend(id)) { text = label, tooltip = BackendTip(id) };
                Plain(c);
                c.style.height = 26; c.style.paddingLeft = 10; c.style.paddingRight = 10; c.style.marginRight = 6; c.style.marginBottom = 4;
                c.style.fontSize = 12;
                c.style.borderTopWidth = c.style.borderBottomWidth = c.style.borderLeftWidth = c.style.borderRightWidth = 1;
                Round(c, 6);
                _backendChips[id] = c;
                chipsRow.Add(c);
            }
            _settings.Add(chipsRow);
            // Cloud consent card (shared spec): shown before the first switch to Claude, and again from the link.
            _consentCard = new VisualElement { style = { display = DisplayStyle.None, marginBottom = 8, flexShrink = 0 } };
            _settings.Add(_consentCard);
            _consentLink = new Button(() => ShowConsent(LocalAgent.BackendClaude)) { text = "Cloud consent…", tooltip = "Show the Claude consent card again to change your choice" };
            Plain(_consentLink);
            _consentLink.style.color = Muted; _consentLink.style.fontSize = 11; _consentLink.style.alignSelf = Align.FlexStart;
            _consentLink.style.marginBottom = 6; _consentLink.style.paddingLeft = 0;
            _settings.Add(_consentLink);

            // Context presets (shared/agent-core): the working budget; the chat compacts itself at 75% of it.
            var ctxLabel = new Label("Context (compacts at 75%)") { style = { color = Muted, fontSize = 11, marginBottom = 4 } };
            var ctxRow = Row();
            ctxRow.style.flexWrap = Wrap.Wrap;
            ctxRow.style.marginBottom = 6;
            foreach (var p in AgentCore.Presets)
            {
                var id = p.Id;
                var tip = p.Tokens > 0 ? $"{p.Tokens / 1024}K tokens, capped at the server's window" : "The server's whole window";
                var c = new Button(() => { LocalAgent.ContextPreset = id; Refresh(); }) { text = p.Label, tooltip = tip };
                Plain(c);
                c.style.height = 24; c.style.paddingLeft = 9; c.style.paddingRight = 9; c.style.marginRight = 6; c.style.marginBottom = 4;
                c.style.fontSize = 12;
                c.style.borderTopWidth = c.style.borderBottomWidth = c.style.borderLeftWidth = c.style.borderRightWidth = 1;
                Round(c, 6);
                _ctxChips[id] = c;
                ctxRow.Add(c);
            }
            _settings.Add(ctxLabel);
            _settings.Add(ctxRow);
            // Measured launch profiles for this PC (shared/agent-core/model-profiles.json), as in the three.js panel.
            _profLabel = new Label("Tuned for this PC") { style = { color = Muted, fontSize = 11, marginBottom = 4 } };
            _profBox = new VisualElement { style = { marginBottom = 6 } };
            _settings.Add(_profLabel);
            _settings.Add(_profBox);
            var server = new TextField("Server (/v1)") { value = LocalAgent.Server };
            server.RegisterValueChangedCallback(e => { LocalAgent.Server = e.newValue; LocalAgent.CheckOnline(); });
            var think = new Toggle("Let the model think (slower, better plans)") { value = LocalAgent.Thinking };
            think.RegisterValueChangedCallback(e => { LocalAgent.Thinking = e.newValue; Refresh(); });
            var claudeModel = new TextField("Claude model") { value = LocalAgent.ClaudeModel, tooltip = "Empty = Claude Code's default. Or an alias/id: opus, sonnet, haiku, claude-opus-5-5…" };
            claudeModel.RegisterValueChangedCallback(e => { LocalAgent.ClaudeModel = e.newValue; LocalAgent.CheckOnline(); });
            var sys = new Toggle("Allow system access (processes, network, file deletion)") { value = LocalAgent.AllowSystem };
            sys.RegisterValueChangedCallback(e => LocalAgent.AllowSystem = e.newValue);
            _localOnly = new VisualElement[] { ctxLabel, ctxRow, server, think };
            _serverField = server;
            _cloudOnly = new VisualElement[] { claudeModel };
            foreach (var f in new VisualElement[] { server, think, claudeModel, sys }) { f.style.color = Text2; _settings.Add(f); }
            root.Add(_settings);

            // -- transcript -------------------------------------------------------------
            _chat = new ScrollView(ScrollViewMode.Vertical) { style = { flexGrow = 1 } };
            _chat.contentContainer.style.paddingLeft = _chat.contentContainer.style.paddingRight = 12;
            _chat.contentContainer.style.paddingTop = 10;
            root.Add(_chat);
            _working = new Label("Working…") { style = { color = Muted, fontSize = 12, marginLeft = 14, display = DisplayStyle.None } };
            root.Add(_working);

            // -- composer: one rounded box, input on top, buttons inside the bar -------
            _composer = new VisualElement { style = { marginLeft = 12, marginRight = 12, marginTop = 6, marginBottom = 12 } };
            Card(_composer, Surface, ComposerLine, 12);
            _composer.style.paddingLeft = _composer.style.paddingRight = _composer.style.paddingTop = _composer.style.paddingBottom = 0;

            _input = new TextField { multiline = true };
            _input.textEdition.placeholder = "Ask the local model…";
            _input.tooltip = "Enter sends, Shift+Enter adds a new line";
            _input.style.marginLeft = _input.style.marginRight = _input.style.marginTop = _input.style.marginBottom = 0;
            _input.style.minHeight = 42;
            _input.style.whiteSpace = WhiteSpace.Normal;
            var box = _input.Q(className: TextField.inputUssClassName);
            if (box != null)
            {
                box.style.backgroundColor = Color.clear;
                box.style.borderTopWidth = box.style.borderBottomWidth = box.style.borderLeftWidth = box.style.borderRightWidth = 0;
                box.style.paddingLeft = 11; box.style.paddingRight = 11; box.style.paddingTop = 10; box.style.paddingBottom = 2;
                box.style.color = Muted;   // placeholder shows muted; typed text turns ink
                _input.RegisterValueChangedCallback(e => box.style.color = string.IsNullOrEmpty(e.newValue) ? Muted : Text);
            }
            _input.RegisterCallback<KeyDownEvent>(e =>
            {
                if ((e.keyCode == KeyCode.Return || e.keyCode == KeyCode.KeypadEnter) && !e.shiftKey)
                {
                    SendInput();
                    e.StopImmediatePropagation();
                }
                // Ctrl+V: a picture on the clipboard, picture files copied in Explorer, or a picture's path is
                // attached; anything else is left to the text field.
                else if (e.keyCode == KeyCode.V && (e.ctrlKey || e.commandKey) && PastePictures())
                {
                    e.StopImmediatePropagation();
#pragma warning disable CS0618
                    e.PreventDefault();
#pragma warning restore CS0618
                }
            }, TrickleDown.TrickleDown);
            // the text field's own paste arrives as a command: swallow it when the key press attached a picture
            _input.RegisterCallback<ExecuteCommandEvent>(e =>
            {
                if (e.commandName == "Paste" && Time.realtimeSinceStartup - _pastedAt < 0.5f) e.StopImmediatePropagation();
            }, TrickleDown.TrickleDown);
            _input.RegisterCallback<FocusInEvent>(_ => SetBorder(_composer, Blue));
            _input.RegisterCallback<FocusOutEvent>(_ => SetBorder(_composer, ComposerLine));
            // attached pictures: a chip each (thumbnail, name, remove), then the last problem in plain words
            _tray = Row();
            _tray.style.flexWrap = Wrap.Wrap;
            _tray.style.paddingLeft = 8; _tray.style.paddingRight = 8; _tray.style.paddingTop = 8;
            _tray.style.display = DisplayStyle.None;
            _trayNote = new Label("") { style = { color = Warn, fontSize = 11, whiteSpace = WhiteSpace.Normal, paddingLeft = 12, paddingRight = 12, paddingTop = 6, display = DisplayStyle.None } };
            _composer.Add(_tray);
            _composer.Add(_trayNote);
            _composer.Add(_input);
            // drop picture files (from Explorer or the Project window) anywhere on the panel
            root.RegisterCallback<DragUpdatedEvent>(e =>
            {
                if (DroppedPictures().Count > 0) DragAndDrop.visualMode = DragAndDropVisualMode.Copy;
            });
            root.RegisterCallback<DragPerformEvent>(e =>
            {
                var pics = DroppedPictures();
                if (pics.Count == 0) return;
                DragAndDrop.AcceptDrag();
                Attachments.Add(pics);
                DrawTray();
                _input.Focus();
            });

            var bar = Row();
            bar.style.paddingLeft = 7; bar.style.paddingRight = 7; bar.style.paddingTop = 4; bar.style.paddingBottom = 7;

            // context ring + %, as in the ComfyUI composer
            _ring = new VisualElement { style = { width = 18, height = 18, marginLeft = 4 }, tooltip = "Context window used" };
            _ring.generateVisualContent += DrawRing;
            bar.Add(_ring);
            _ctx = new Label("—") { tooltip = "Context window used", style = { color = Muted, fontSize = 11, marginLeft = 4, marginRight = 4 } };
            bar.Add(_ctx);

            // model chip: name + dim detail + caret; opens settings
            var chip = new Button(ToggleSettings) { tooltip = "Model and settings" };
            _chip = chip;
            chip.style.overflow = Overflow.Hidden;
            Plain(chip);
            chip.style.flexDirection = FlexDirection.Row;
            chip.style.alignItems = Align.Center;
            chip.style.height = 30; chip.style.paddingLeft = 7; chip.style.paddingRight = 7;
            chip.style.flexShrink = 1; chip.style.minWidth = 0;
            Round(chip, 6);
            _modelName = new Label("Local model") { style = { color = Text, fontSize = 12, unityFontStyleAndWeight = FontStyle.Bold, overflow = Overflow.Hidden, flexShrink = 1, textOverflow = TextOverflow.Ellipsis } };
            _modelDim = new Label("") { style = { color = Muted, fontSize = 12, marginLeft = 5, flexShrink = 0 } };
            var caret = Pi(PiAngleDown, 10, Muted);
            caret.style.marginLeft = 5;
            chip.Add(_modelName); chip.Add(_modelDim); chip.Add(caret);
            Hoverable(chip, caret, Color.clear);
            bar.Add(chip);

            bar.Add(new VisualElement { style = { flexGrow = 1, minWidth = 4 } });
            bar.Add(IconButton(PiPlusCircle, "Attach a picture (or drop it here, or paste with Ctrl+V)", PickPictures));
            foreach (var (icon, tip, prompt) in BarActions)
                bar.Add(IconButton(icon, tip, () => Send(prompt)));

            _send = new Button(() => { if (LocalAgent.Busy) LocalAgent.Stop(); else SendInput(); }) { tooltip = "Send (Enter)" };
            Plain(_send);
            _send.style.width = 30; _send.style.height = 30; _send.style.marginLeft = 3;
            _send.style.alignItems = Align.Center; _send.style.justifyContent = Justify.Center;
            _sendIcon = Pi(PiSend, 14, Color.white);
            _send.Add(_sendIcon);
            Round(_send, 10);
            bar.Add(_send);
            _composer.Add(bar);
            root.Add(_composer);

            root.RegisterCallback<GeometryChangedEvent>(e => FitWidth(e.newRect.width));

            LocalAgent.CheckOnline();
            Refresh();
        }

        /// <summary>
        /// Docked beside the Hierarchy the panel is ~220 px wide. Like the ComfyUI composer at narrow widths,
        /// drop the words and keep the controls: the status pill shrinks to its dot, and the model chip to its
        /// caret (full name in its tooltip). The words come back when the dock is widened.
        /// </summary>
        void FitWidth(float w)
        {
            bool narrow = w < 330, mid = w < 400;
            _pill.style.display = narrow ? DisplayStyle.None : DisplayStyle.Flex;
            _pillDot.style.marginRight = narrow ? 0 : 6;
            _modelName.style.display = narrow ? DisplayStyle.None : DisplayStyle.Flex;
            _modelDim.style.display = mid ? DisplayStyle.None : DisplayStyle.Flex;
            _ctx.style.display = narrow ? DisplayStyle.None : DisplayStyle.Flex;
            _chip.style.paddingLeft = narrow ? 4 : 7;
            _chip.style.paddingRight = narrow ? 4 : 7;
        }

        void PickBackend(string id)
        {
            if (LocalAgent.Busy) return;
            if (id == LocalAgent.BackendClaude && !CloudConsent.Agreed(id)) { ShowConsent(id); return; }
            SetBackend(id);
        }

        void SetBackend(string id)
        {
            LocalAgent.Backend = id;
            LocalAgent.CheckOnline();
            _drawn = -1;
            Refresh();
        }

        // The card informs and asks, nothing else: the shared sentences in the spec's order, then the two buttons.
        void ShowConsent(string provider)
        {
            var (title, body, use, stay, change) = CloudConsent.Text(provider);
            _consentCard.Clear();
            Card(_consentCard, Bg, Blue, 8);
            _consentCard.style.paddingLeft = _consentCard.style.paddingRight = 10;
            _consentCard.style.paddingTop = _consentCard.style.paddingBottom = 8;
            _consentCard.Add(new Label(title) { style = { color = Text, fontSize = 13, unityFontStyleAndWeight = FontStyle.Bold, whiteSpace = WhiteSpace.Normal, marginBottom = 4 } });
            foreach (var line in body)
                _consentCard.Add(new Label(line) { style = { color = Text2, fontSize = 12, whiteSpace = WhiteSpace.Normal, marginBottom = 4 } });
            var row = Row();
            row.style.marginTop = 2;
            Button Btn(string text, bool primary, System.Action a)
            {
                var b = new Button(a) { text = text };
                Plain(b);
                b.style.height = 26; b.style.paddingLeft = 12; b.style.paddingRight = 12; b.style.marginRight = 6; b.style.fontSize = 12;
                b.style.borderTopWidth = b.style.borderBottomWidth = b.style.borderLeftWidth = b.style.borderRightWidth = 1;
                Round(b, 6);
                b.style.backgroundColor = primary ? SendBlue : Color.clear;
                b.style.color = primary ? Color.white : Text2;
                SetBorder(b, primary ? SendBlue : Line);
                return b;
            }
            row.Add(Btn(use, true, () => { CloudConsent.Set(provider, "use"); _consentCard.style.display = DisplayStyle.None; SetBackend(provider); }));
            row.Add(Btn(stay, false, () => { CloudConsent.Set(provider, "stay"); _consentCard.style.display = DisplayStyle.None; SetBackend(LocalAgent.BackendLocal); }));
            _consentCard.Add(row);
            _consentCard.Add(new Label(change) { style = { color = Muted, fontSize = 11, marginTop = 6, whiteSpace = WhiteSpace.Normal } });
            _consentCard.style.display = DisplayStyle.Flex;
        }

        void ToggleSettings()
        {
            var open = _settings.style.display == DisplayStyle.None;
            _settings.style.display = open ? DisplayStyle.Flex : DisplayStyle.None;
            if (!open) return;
            ModelProfiles.Load();   // re-read: the coordinating session updates the file as tunes finish
            _profSig = null;
            ModelProfiles.CheckLive(LocalAgent.Poke);
            Refresh();
        }

        // "Tuned for this PC" rows: name, then a line of measured numbers; the port tag gets a dot when it answers.
        void DrawProfiles()
        {
            var models = ModelProfiles.Models;
            var active = ModelProfiles.Active();
            var live = ModelProfiles.Live;
            var sig = string.Join("|", models.Select(m => m.Id + m.Status)) + "/" + active?.Id + "/" + string.Join(",", live) + "/" + LocalAgent.Busy;
            if (sig == _profSig) return;
            _profSig = sig;
            _profBox.Clear();
            foreach (var m in models)
            {
                var p = m;
                var on = active == p;
                var row = new Button(() =>
                {
                    if (LocalAgent.Busy) return;
                    ModelProfiles.Pick(p);
                    if (_serverField != null) _serverField.SetValueWithoutNotify(LocalAgent.Server);
                    _profSig = null;
                    Refresh();
                });
                Plain(row);
                row.style.flexDirection = FlexDirection.Row;
                row.style.alignItems = Align.Center;
                row.style.paddingLeft = 9; row.style.paddingRight = 9; row.style.paddingTop = 5; row.style.paddingBottom = 5;
                row.style.marginBottom = 4;
                row.style.flexShrink = 0;   // the settings card must not squeeze rows into the fields below
                row.style.borderTopWidth = row.style.borderBottomWidth = row.style.borderLeftWidth = row.style.borderRightWidth = 1;
                Round(row, 6);
                row.style.backgroundColor = on ? Tint : Color.clear;
                SetBorder(row, on ? Blue : Line);
                var up = live.Contains(p.Port);
                row.tooltip = $"{p.Label} · {p.Engine} · port {p.Port}{(up ? " (running)" : " (not running)")}\n{p.Status}" +
                              (string.IsNullOrEmpty(p.Notes) ? "" : "\n" + p.Notes) +
                              (LocalAgent.Busy ? "\nWait for the current run to finish to switch." : "");
                var col = new VisualElement { style = { flexGrow = 1, flexShrink = 1, minWidth = 0 } };
                var name = new Label(p.Label) { style = { unityTextAlign = TextAnchor.MiddleLeft, color = on ? AccentInk : Text2, fontSize = 12, overflow = Overflow.Hidden, textOverflow = TextOverflow.Ellipsis, whiteSpace = WhiteSpace.NoWrap } };
                var meta = new Label(ModelProfiles.Meta(p)) { style = { unityTextAlign = TextAnchor.MiddleLeft, color = Muted, fontSize = 11, overflow = Overflow.Hidden, textOverflow = TextOverflow.Ellipsis, whiteSpace = WhiteSpace.NoWrap } };
                col.Add(name); col.Add(meta);
                var tag = new Label((up ? "\u25CF " : "") + ":" + p.Port) { style = { color = up ? Good : Muted, fontSize = 11, marginLeft = 8, flexShrink = 0 } };
                row.Add(col); row.Add(tag);
                _profBox.Add(row);
            }
        }

        void DrawRing(MeshGenerationContext ctx)
        {
            var p = ctx.painter2D;
            var c = new Vector2(9, 9);
            p.lineWidth = 2;
            p.strokeColor = new Color(Muted.r, Muted.g, Muted.b, 0.35f);
            p.BeginPath();
            p.Arc(c, 7, Angle.Degrees(0), Angle.Degrees(360));
            p.Stroke();
            if (_ringPct <= 0) return;
            p.strokeColor = AccentInk;
            p.lineCap = LineCap.Round;
            p.BeginPath();
            p.Arc(c, 7, Angle.Degrees(-90), Angle.Degrees(-90 + 360 * Mathf.Clamp01(_ringPct)));
            p.Stroke();
        }

        // ------------------------------------------------------------------ attached pictures (Attachments.cs)
        VisualElement _tray;
        Label _trayNote;
        float _pastedAt = -10f;
        static readonly Dictionary<string, Texture2D> Thumbs = new Dictionary<string, Texture2D>();

        static List<string> DroppedPictures() =>
            (DragAndDrop.paths ?? new string[0]).Where(Attachments.IsImage).Select(System.IO.Path.GetFullPath).ToList();

        void PickPictures()
        {
            var path = EditorUtility.OpenFilePanelWithFilters("Attach a picture", "", new[] { "Pictures", "png,jpg,jpeg,webp,gif,bmp" });
            if (string.IsNullOrEmpty(path)) return;
            Attachments.Add(new[] { path });
            DrawTray();
            _input.Focus();
        }

        /// <summary>True when Ctrl+V attached something (or said why it could not), so the text paste is skipped.</summary>
        bool PastePictures()
        {
            var took = false;
            if (Attachments.ClipboardKind().Length > 0) { Attachments.Paste(); took = true; }
            else
            {
                var paths = Attachments.PathsInText(GUIUtility.systemCopyBuffer);
                if (paths.Count > 0) { Attachments.Add(paths); took = true; }
            }
            if (took) { _pastedAt = Time.realtimeSinceStartup; DrawTray(); }
            return took;
        }

        /// <summary>A square thumbnail of a picture file (png and jpg; other kinds show a plain tile).</summary>
        static VisualElement Thumb(string path, float size, float radius)
        {
            if (!Thumbs.TryGetValue(path, out var tex) || tex == null)
            {
                tex = null;
                try
                {
                    var t = new Texture2D(2, 2, TextureFormat.RGBA32, false) { hideFlags = HideFlags.HideAndDontSave };
                    if (ImageConversion.LoadImage(t, System.IO.File.ReadAllBytes(path))) tex = t; else DestroyImmediate(t);
                }
                catch { /* unreadable: plain tile */ }
                Thumbs[path] = tex;
            }
            var v = new Image { image = tex, scaleMode = ScaleMode.ScaleAndCrop };
            v.style.width = v.style.height = size;
            v.style.flexShrink = 0;
            v.style.backgroundColor = Hover;
            v.style.overflow = Overflow.Hidden;
            Round(v, radius);
            return v;
        }

        void DrawTray()
        {
            if (_tray == null) return;
            _tray.Clear();
            var items = Attachments.Tray;
            _tray.style.display = items.Count > 0 ? DisplayStyle.Flex : DisplayStyle.None;
            for (var i = 0; i < items.Count; i++)
            {
                var at = i;
                var chip = Row();
                chip.tooltip = items[i].Name + " (picture)";
                Card(chip, Hover, Line, 8);
                chip.style.height = 30; chip.style.marginRight = 6; chip.style.marginBottom = 4;
                chip.style.paddingLeft = 4; chip.style.paddingRight = 2; chip.style.paddingTop = chip.style.paddingBottom = 0;
                chip.style.maxWidth = 170;
                chip.Add(Thumb(items[i].Path, 22, 4));
                chip.Add(new Label(items[i].Name) { style = { color = Text2, fontSize = 11, marginLeft = 6, flexShrink = 1, overflow = Overflow.Hidden, textOverflow = TextOverflow.Ellipsis, whiteSpace = WhiteSpace.NoWrap } });
                var x = new Button(() => { Attachments.Remove(at); DrawTray(); }) { text = "\u00d7", tooltip = "Remove " + items[i].Name };
                Plain(x);
                x.style.width = 20; x.style.height = 20; x.style.marginLeft = 2; x.style.color = Muted; x.style.fontSize = 14;
                x.style.unityTextAlign = TextAnchor.MiddleCenter;
                Round(x, 5);
                Hoverable(x, null, Color.clear);
                chip.Add(x);
                _tray.Add(chip);
            }
            _trayNote.text = Attachments.Note ?? "";
            _trayNote.style.display = string.IsNullOrEmpty(Attachments.Note) ? DisplayStyle.None : DisplayStyle.Flex;
        }

        /// <summary>A small text button that copies a picture file to the clipboard and says so.</summary>
        static Button CopyButton(string label, System.Func<string> path)
        {
            Button b = null;
            b = new Button(() =>
            {
                var (ok, said) = Attachments.CopyPicture(path());
                b.text = ok ? "Copied" : "Not copied";
                b.tooltip = said;
                b.schedule.Execute(() => b.text = label).StartingIn(1600);
            }) { text = label, tooltip = "Copy this picture to the clipboard" };
            Plain(b);
            b.style.color = AccentInk; b.style.fontSize = 11; b.style.height = 20;
            b.style.paddingLeft = 6; b.style.paddingRight = 6; b.style.marginLeft = 6;
            Round(b, 5);
            Hoverable(b, null, Color.clear);
            return b;
        }

        void SendInput()
        {
            var t = _input.value;
            if (Send(t)) _input.value = "";
        }

        bool Send(string t)
        {
            var ok = LocalAgent.Send(t);
            Refresh();
            return ok;
        }

        void Refresh()
        {
            if (_chat == null) return;
            DrawTray();
            var on = LocalAgent.Online;
            _pill.text = on == true ? "connected" : on == false ? "offline" : "connecting…";
            _pillBox.tooltip = _pill.text;
            _pillDot.style.backgroundColor = on == true ? Good : on == false ? Bad : Warn;
            _modelName.text = LocalAgent.InDemo ? AgentCore.T("demo_label") : string.IsNullOrEmpty(LocalAgent.Model) ? "Local model" : ShortModel(LocalAgent.Model);
            _modelName.parent.tooltip = (string.IsNullOrEmpty(LocalAgent.Model) ? "" : LocalAgent.Model + " — ") + "model and settings";
            _input.textEdition.placeholder = LocalAgent.IsCloud ? "Ask Claude…" : "Ask the local model…";
            _modelDim.text = LocalAgent.IsCloud ? "subscription" : LocalAgent.Thinking ? "thinking" : "fast";
            foreach (var kv in _backendChips)
            {
                var picked = kv.Key == LocalAgent.Backend;
                kv.Value.style.backgroundColor = picked ? Tint : Color.clear;
                kv.Value.style.color = picked ? AccentInk : Text2;
                SetBorder(kv.Value, picked ? Blue : Line);
            }
            var preset = LocalAgent.ContextPreset;
            var prof = ModelProfiles.Active();
            foreach (var p in AgentCore.Presets)
                if (_ctxChips.TryGetValue(p.Id, out var chip))
                {
                    // With a measured profile picked, each size shows its speed and the room left for the viewport.
                    var c = prof?.For(p.Id);
                    chip.text = p.Label + (c != null && !double.IsNaN(c.TokS) ? $" · {c.TokS:0.#} tok/s" : "");
                    chip.tooltip = (p.Tokens > 0 ? $"{p.Tokens / 1024}K tokens, capped at the server's window" : "The server's whole window") +
                                   ModelProfiles.PresetMeta(prof, p.Id);
                }
            if (_profBox != null) DrawProfiles();
            foreach (var kv in _ctxChips)
            {
                var picked = kv.Key == preset;
                kv.Value.style.backgroundColor = picked ? Tint : Color.clear;
                kv.Value.style.color = picked ? AccentInk : Text2;
                SetBorder(kv.Value, picked ? Blue : Line);
            }
            foreach (var f in _localOnly) f.style.display = LocalAgent.IsCloud ? DisplayStyle.None : DisplayStyle.Flex;
            foreach (var f in _cloudOnly) f.style.display = LocalAgent.IsCloud ? DisplayStyle.Flex : DisplayStyle.None;
            if (_consentLink != null)
                _consentLink.style.display = CloudConsent.Get(LocalAgent.BackendClaude) != null ? DisplayStyle.Flex : DisplayStyle.None;
            if (_profBox != null)
                _profLabel.style.display = _profBox.style.display =
                    !LocalAgent.IsCloud && ModelProfiles.Models.Count > 0 ? DisplayStyle.Flex : DisplayStyle.None;
            _sendIcon.text = PiFont() != null ? (LocalAgent.Busy ? PiStop : PiSend) : Fallback(LocalAgent.Busy ? PiStop : PiSend);
            _send.tooltip = LocalAgent.Busy ? "Stop" : "Send (Enter)";
            _send.style.backgroundColor = LocalAgent.Busy ? Hex("#dc3c3c") : SendBlue;
            _working.style.display = LocalAgent.Busy ? DisplayStyle.Flex : DisplayStyle.None;
            var used = LocalAgent.ContextUsed;
            var size = LocalAgent.Budget;   // the preset's working budget (compaction at 75% of it)
            _ringPct = size > 0 ? (float)used / size : 0f;
            _ctx.text = used <= 0 ? "—" : size > 0 ? Mathf.Max(1, Mathf.RoundToInt(_ringPct * 100)) + "%" : (used / 1000f).ToString("0.0") + "k";
            _ctx.tooltip = used <= 0 ? "Context window used" : size > 0 ? $"Context ~{used:N0} of {size:N0} tokens" : $"{used:N0} tokens in context (server did not report its window)";
            _ring.MarkDirtyRepaint();

            var log = LocalAgent.Snapshot();
            // Redraw when the log grows, or when the model name arrives after an empty chat was drawn (its title shows the name).
            // ...or when the first-run state (looking / setup / found) changed (LocalPanelWindow.FirstRun.cs).
            var frSig = FirstRunSig();
            if (log.Count == _drawn && (log.Count > 0 || (_drawnModel == LocalAgent.Model && _drawnFirstRun == frSig))) return;
            _drawn = log.Count;
            _drawnModel = LocalAgent.Model;
            _drawnFirstRun = frSig;
            _chat.Clear();
            if (log.Count == 0) _chat.Add(FirstRunState() ?? EmptyState());
            foreach (var e in log) _chat.Add(Bubble(e));
            _chat.schedule.Execute(() => _chat.scrollOffset = new Vector2(0, float.MaxValue));
        }

        VisualElement Bubble(LocalAgent.Entry e)
        {
            switch (e.Kind)
            {
                case "tool":
                case "error":
                case "info":
                {
                    // Activity card, like ComfyUI's .cmcp-activity: tool icon in accent, text, green check when done.
                    var err = e.Kind == "error";
                    var info = e.Kind == "info";
                    var card = Row();
                    Card(card, err ? ErrBg : Surface, Line, 10);
                    card.style.paddingLeft = card.style.paddingRight = 10;
                    card.style.paddingTop = card.style.paddingBottom = 7;
                    card.style.marginTop = 1; card.style.marginBottom = 1;
                    var icon = Pi(err ? PiWarn : info ? PiInfo : ToolIcon(e), 13, err ? Bad : info ? Muted : AccentInk);
                    icon.style.width = 16; icon.style.marginRight = 8;
                    card.Add(icon);
                    card.Add(new Label(e.Text)
                    {
                        style = { color = err ? Bad : info ? Muted : Text2, fontSize = 12, whiteSpace = WhiteSpace.Normal, flexShrink = 1, flexGrow = 1 },
                    });
                    if (e.Kind == "tool" && e.Tool == "look")   // copy the picture the model was shown (the newest look)
                        card.Add(CopyButton("Copy picture", () => LocalAgent.LastLookPath));
                    if (e.Kind == "tool")
                    {
                        var ok = Pi(PiCheck, 11, Good);
                        ok.style.marginLeft = 6;
                        card.Add(ok);
                    }
                    return card;
                }
                case "pics":
                {
                    // The pictures sent with the message above: thumbnails on the right, each with Copy.
                    var row = Row();
                    row.style.justifyContent = Justify.FlexEnd; row.style.flexWrap = Wrap.Wrap; row.style.marginBottom = 6;
                    foreach (var path in e.Text.Split('\n'))
                    {
                        var p = path;
                        var cell = new VisualElement { style = { alignItems = Align.Center, marginLeft = 8 }, tooltip = System.IO.Path.GetFileName(p) };
                        var th = Thumb(p, 64, 6);
                        SetBorder(th, Line);
                        th.style.borderTopWidth = th.style.borderBottomWidth = th.style.borderLeftWidth = th.style.borderRightWidth = 1;
                        cell.Add(th);
                        var copy = CopyButton("Copy", () => p);
                        copy.style.marginLeft = 0; copy.style.marginTop = 2; copy.style.color = Muted;
                        cell.Add(copy);
                        row.Add(cell);
                    }
                    return row;
                }
                default:
                {
                    var you = e.Kind == "you";
                    var b = new Label(e.Text)
                    {
                        selection = { isSelectable = true },
                        style =
                        {
                            color = Text, whiteSpace = WhiteSpace.Normal, maxWidth = Length.Percent(you ? 90 : 100),
                            alignSelf = you ? Align.FlexEnd : Align.Stretch,
                            backgroundColor = you ? Tint : Color.clear,
                            paddingLeft = you ? 12 : 0, paddingRight = you ? 12 : 0, paddingTop = you ? 9 : 2, paddingBottom = you ? 9 : 2,
                            marginTop = 6, marginBottom = 6,
                        },
                    };
                    Round(b, 10);
                    return b;
                }
            }
        }

        VisualElement EmptyState()
        {
            var e = new VisualElement { style = { marginTop = 18 } };
            var spark = Pi(PiSparkles, 22, AccentInk);
            spark.style.alignSelf = Align.FlexStart;
            spark.style.marginBottom = 10;
            e.Add(spark);
            var name = LocalAgent.InDemo ? AgentCore.T("demo_label") : string.IsNullOrEmpty(LocalAgent.Model) ? "Your local model" : ShortModel(LocalAgent.Model);
            e.Add(new Label(name + " is at your scene")
                { style = { color = Text, fontSize = 18, unityFontStyleAndWeight = FontStyle.Bold, whiteSpace = WhiteSpace.Normal, marginBottom = 6 } });
            e.Add(new Label(LocalAgent.IsCloud
                    ? "Build, edit and check the open scene in chat. Claude Code on your subscription drives this editor's tools; nothing runs on your GPU."
                    : "Build, edit and check the open scene in chat. Everything runs on this PC.")
                { style = { color = Muted, fontSize = 12, whiteSpace = WhiteSpace.Normal, marginBottom = 16 } });
            if (!LocalAgent.IsCloud && !LocalAgent.InDemo && !string.IsNullOrEmpty(FirstRun.Found))
                e.Add(new Label(FirstRun.Found) { style = { color = Good, fontSize = 12, whiteSpace = WhiteSpace.Normal, marginTop = -8, marginBottom = 12 } });
            foreach (var (exIcon, ex) in Examples)
            {
                var b = new Button(() => { _input.value = ex; _input.Focus(); }) { tooltip = "Put this in the chat box" };
                Plain(b);
                Card(b, Surface, Line, 10);
                b.style.flexDirection = FlexDirection.Row;
                b.style.alignItems = Align.Center;
                b.style.marginBottom = 6;
                b.style.paddingLeft = 12; b.style.paddingRight = 12; b.style.paddingTop = 10; b.style.paddingBottom = 10;
                var lead = Pi(exIcon, 13, AccentInk);
                lead.style.width = 16; lead.style.marginRight = 10;
                b.Add(lead);
                b.Add(new Label(ex) { style = { color = Text, fontSize = 12, whiteSpace = WhiteSpace.Normal, flexShrink = 1, flexGrow = 1, unityTextAlign = TextAnchor.MiddleLeft } });
                var go = Pi(PiArrowUpRight, 11, Muted);
                go.style.marginLeft = 6;
                b.Add(go);
                b.RegisterCallback<PointerEnterEvent>(_ => { b.style.backgroundColor = Hover; SetBorder(b, AccentInk); });
                b.RegisterCallback<PointerLeaveEvent>(_ => { b.style.backgroundColor = Surface; SetBorder(b, Line); });
                e.Add(b);
            }
            return e;
        }

        static string ShortModel(string id)
        {
            // "qwen4-35b-a3b-gsq-rco-iq3_xxs" -> "Qwen4 35B-A3B": family + size, quant tags dropped (full id in the tooltip).
            // "claude-opus-5-5" -> "Claude Opus 5.5"; a bare alias ("opus") -> "Opus".
            var parts = id.Replace(".gguf", "").Split('-');
            if (parts.Length >= 2 && parts[0].Equals("claude", System.StringComparison.OrdinalIgnoreCase))
            {
                var tier = char.ToUpper(parts[1][0]) + parts[1].Substring(1);
                var ver = parts.Skip(2).TakeWhile(x => x.Length <= 2 && x.All(char.IsDigit)).ToList();
                return "Claude " + tier + (ver.Count > 0 ? " " + string.Join(".", ver) : "");
            }
            if (parts.Length == 0 || parts[0].Length == 0) return id;
            var name = char.ToUpper(parts[0][0]) + parts[0].Substring(1);
            if (parts.Length > 1 && System.Text.RegularExpressions.Regex.IsMatch(parts[1], @"^\d+(\.\d+)?[bm]$", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            {
                name += " " + parts[1].ToUpper();
                if (parts.Length > 2 && System.Text.RegularExpressions.Regex.IsMatch(parts[2], @"^a\d+(\.\d+)?b$", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
                    name += "-" + parts[2].ToUpper();
            }
            return name;
        }

        // ---------------------------------------------------------------- style helpers

        static VisualElement Row() => new VisualElement { style = { flexDirection = FlexDirection.Row, alignItems = Align.Center } };

        static void Round(VisualElement v, float r) =>
            v.style.borderTopLeftRadius = v.style.borderTopRightRadius = v.style.borderBottomLeftRadius = v.style.borderBottomRightRadius = r;

        static void SetBorder(VisualElement v, Color c) =>
            v.style.borderTopColor = v.style.borderBottomColor = v.style.borderLeftColor = v.style.borderRightColor = c;

        static void Card(VisualElement v, Color bg, Color line, float radius)
        {
            v.style.backgroundColor = bg;
            v.style.paddingLeft = v.style.paddingRight = 10;
            v.style.paddingTop = v.style.paddingBottom = 8;
            Round(v, radius);
            v.style.borderTopWidth = v.style.borderBottomWidth = v.style.borderLeftWidth = v.style.borderRightWidth = 1;
            SetBorder(v, line);
        }

        /// <summary>Strip the theme's button look (background, border, margins).</summary>
        static void Plain(Button b)
        {
            b.style.backgroundColor = Color.clear;
            b.style.borderTopWidth = b.style.borderBottomWidth = b.style.borderLeftWidth = b.style.borderRightWidth = 0;
            b.style.marginLeft = b.style.marginRight = b.style.marginTop = b.style.marginBottom = 0;
            b.style.paddingLeft = b.style.paddingRight = b.style.paddingTop = b.style.paddingBottom = 0;
        }

        static void Hoverable(VisualElement v, VisualElement icon, Color rest)
        {
            v.RegisterCallback<PointerEnterEvent>(_ => { v.style.backgroundColor = Hover; if (icon != null) icon.style.color = Text; });
            v.RegisterCallback<PointerLeaveEvent>(_ => { v.style.backgroundColor = rest; if (icon != null) icon.style.color = Muted; });
        }

        /// <summary>30 px square icon button with a muted PrimeIcons glyph that brightens on hover.</summary>
        static Button IconButton(string code, string tip, System.Action a)
        {
            var b = new Button(a) { tooltip = tip };
            Plain(b);
            b.style.width = 30; b.style.height = 30; b.style.marginLeft = 2;
            b.style.alignItems = Align.Center; b.style.justifyContent = Justify.Center;
            Round(b, 6);
            var icon = Pi(code, 14, Muted);
            b.Add(icon);
            Hoverable(b, icon, Color.clear);
            return b;
        }

        static Color Hex(string h) => ColorUtility.TryParseHtmlString(h, out var c) ? c : Color.magenta;
    }
}
