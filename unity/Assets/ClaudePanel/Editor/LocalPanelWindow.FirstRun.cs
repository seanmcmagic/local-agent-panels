// LocalPanelWindow.FirstRun.cs — the "Connect a model" screen in the empty chat (FirstRun.cs has the data and
// logic). Same steps, words and order as the three.js and Blender panels: title, intro, three steps with install
// links, the graphics card, one row per VRAM size (yours outlined, tested/untested in colour), context advice,
// Check again and Try it without a model.
using UnityEngine;
using UnityEngine.UIElements;

namespace ClaudePanel
{
    public partial class LocalPanelWindow
    {
        string _drawnFirstRun;

        static string FirstRunSig() =>
            $"{FirstRun.Setup}|{FirstRun.Detecting}|{FirstRun.Retry}|{FirstRun.Found}|{FirstRun.RetryFailed}|{LocalAgent.Online}|{LocalAgent.InDemo}|{LocalAgent.IsCloud}";

        static bool Looking => !LocalAgent.IsCloud && !LocalAgent.InDemo && !FirstRun.Setup &&
                               (LocalAgent.Online == null || FirstRun.Detecting) && !FirstRun.Retry;

        /// <summary>The setup screen or the "Looking for a model" line, or null for the normal empty chat.</summary>
        VisualElement FirstRunState()
        {
            if (LocalAgent.IsCloud || LocalAgent.InDemo) return null;
            if (FirstRun.Setup) return SetupState();
            if (!Looking) return null;
            var e = new VisualElement { style = { marginTop = 18 } };
            var icon = Pi(PiSearch, 18, AccentInk);
            icon.style.alignSelf = Align.FlexStart;
            icon.style.marginBottom = 8;
            e.Add(icon);
            e.Add(new Label(AgentCore.T("firstrun_looking")) { style = { color = Muted, fontSize = 12 } });
            return e;
        }

        static Label Para(string text, Color color, float size = 12, float bottom = 6) =>
            new Label(text) { style = { color = color, fontSize = size, whiteSpace = WhiteSpace.Normal, marginBottom = bottom } };

        VisualElement SetupState()
        {
            var e = new VisualElement { style = { marginTop = 14 } };
            var link = Pi("\ue9c1", 20, AccentInk);   // pi-link
            link.style.alignSelf = Align.FlexStart;
            link.style.marginBottom = 8;
            e.Add(link);
            e.Add(new Label(AgentCore.T("firstrun_title"))
                { style = { color = Text, fontSize = 18, unityFontStyleAndWeight = FontStyle.Bold, marginBottom = 6 } });
            e.Add(Para(AgentCore.T("firstrun_intro"), Muted, 12, 10));

            VisualElement Step(int n, string text)
            {
                var r = Row();
                r.style.alignItems = Align.FlexStart;
                r.style.marginBottom = 6;
                r.Add(new Label(n + ".") { style = { color = AccentInk, fontSize = 12, width = 16, flexShrink = 0 } });
                r.Add(new Label(text) { style = { color = Text2, fontSize = 12, whiteSpace = WhiteSpace.Normal, flexShrink = 1 } });
                return r;
            }

            e.Add(Step(1, AgentCore.T("firstrun_step1")));
            var links = Row();
            links.style.marginLeft = 16;
            links.style.marginBottom = 8;
            foreach (var a in FirstRun.Apps)
            {
                var url = a.Url;
                var b = new Button(() => Application.OpenURL(url)) { tooltip = url };
                Plain(b);
                Card(b, Surface, Line, 8);
                b.style.flexDirection = FlexDirection.Row;
                b.style.marginRight = 6;
                b.style.paddingTop = b.style.paddingBottom = 5;
                var ic = Pi("\ue93c", 11, AccentInk);   // pi-external-link
                ic.style.marginRight = 6;
                b.Add(ic);
                b.Add(new Label(AgentCore.T("firstrun_install", ("app", a.Name))) { style = { color = AccentInk, fontSize = 12 } });
                links.Add(b);
            }
            e.Add(links);
            var tier = FirstRun.MyTier;
            e.Add(Step(2, tier != null ? AgentCore.T("firstrun_step2", ("model", tier.Model)) : AgentCore.T("firstrun_step2_unknown")));
            e.Add(Step(3, AgentCore.T("firstrun_step3")));
            e.Add(Para(FirstRun.GpuGb > 0 && FirstRun.GpuName != null
                ? AgentCore.T("firstrun_gpu", ("gpu", FirstRun.GpuName), ("vram", FirstRun.GpuGb))
                : AgentCore.T("firstrun_gpu_unknown"), Text2, 12, 6));

            foreach (var t in FirstRun.Tiers)
            {
                var mine = tier != null && t.Label == tier.Label;
                var card = new VisualElement();
                Card(card, Surface, mine ? AccentInk : Line, 10);
                card.style.marginBottom = 6;
                var head = Row();
                head.Add(new Label(t.Label) { style = { color = Muted, fontSize = 12, width = 96, flexShrink = 0 } });
                head.Add(new Label(t.Model) { style = { color = Text, fontSize = 12, unityFontStyleAndWeight = FontStyle.Bold, whiteSpace = WhiteSpace.Normal, flexShrink = 1 } });
                card.Add(head);
                card.Add(Para(AgentCore.T("firstrun_lmstudio", ("name", t.LmStudio)), Text2, 11, 0));
                card.Add(Para(AgentCore.T("firstrun_ollama", ("name", t.Ollama)), Text2, 11, 2));
                if (!string.IsNullOrEmpty(t.Why)) card.Add(Para(t.Why, Muted, 11, 2));
                if (!string.IsNullOrEmpty(t.Also)) card.Add(Para(t.Also, Text2, 11, 2));
                var measured = t.Tested == "measured" || t.Tested == "family";
                card.Add(Para(measured ? AgentCore.T("firstrun_tested_measured", ("test_pc", FirstRun.TestPc))
                    : t.Tested == "same_model" ? AgentCore.T("firstrun_tested_same_model") : AgentCore.T("firstrun_untested"),
                    measured ? Good : Warn, 11, 0));
                e.Add(card);
            }
            // the context-length notes fold away, as in the other panels
            var tips = new Foldout { text = AgentCore.T("firstrun_tips"), value = false };
            tips.style.marginTop = 4;
            var tipsLabel = tips.Q<Toggle>()?.Q<Label>();
            if (tipsLabel != null) tipsLabel.style.color = AccentInk;
            foreach (var a in FirstRun.Apps) tips.Add(Para($"{a.Name}: {a.Context}", Muted, 11, 4));
            e.Add(tips);

            var btns = Row();
            btns.style.marginTop = 8;
            btns.style.marginBottom = 6;
            var check = new Button(LocalAgent.CheckAgain) { tooltip = "Look for LM Studio, Ollama and llama.cpp again" };
            Plain(check);
            Round(check, 10);
            check.style.backgroundColor = SendBlue;
            check.style.flexDirection = FlexDirection.Row;
            check.style.paddingLeft = check.style.paddingRight = 12;
            check.style.paddingTop = check.style.paddingBottom = 7;
            check.style.marginRight = 8;
            var ri = Pi("\ue938", 12, Color.white);   // pi-refresh
            ri.style.marginRight = 6;
            check.Add(ri);
            check.Add(new Label(FirstRun.Detecting ? AgentCore.T("firstrun_checking") : AgentCore.T("firstrun_check"))
                { style = { color = Color.white, fontSize = 12, unityFontStyleAndWeight = FontStyle.Bold } });
            btns.Add(check);
            var demo = new Button(() => LocalAgent.StartDemo()) { tooltip = AgentCore.T("firstrun_demo_note") };
            Plain(demo);
            Card(demo, Surface, Line, 10);
            demo.style.flexDirection = FlexDirection.Row;
            demo.style.paddingTop = demo.style.paddingBottom = 6;
            var pi = Pi("\ue9b3", 12, Text);   // pi-play
            pi.style.marginRight = 6;
            demo.Add(pi);
            demo.Add(new Label(AgentCore.T("firstrun_demo")) { style = { color = Text, fontSize = 12 } });
            btns.Add(demo);
            e.Add(btns);
            if (FirstRun.RetryFailed) e.Add(Para(AgentCore.T("firstrun_still_none"), Warn, 12, 4));
            e.Add(Para(AgentCore.T("firstrun_demo_note"), Muted, 11, 4));
            e.Add(Para(AgentCore.T("firstrun_other"), Muted, 11, 4));
            return e;
        }
    }
}
