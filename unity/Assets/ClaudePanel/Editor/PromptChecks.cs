// Headless check that the tool text carries the hints learned from live runs (no model, no GPU):
//   Unity.exe -batchmode -nographics -projectPath <proj> -executeMethod ClaudePanel.PromptChecks.Run
// Exit 0 = every hint present, 1 = one is missing (listed in the log).
using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace ClaudePanel
{
    public static class PromptChecks
    {
        // (tool, field or "" for the description, text that must be there, why)
        static readonly (string tool, string field, string must, string why)[] Checks =
        {
            ("create_object", "scale", "10x10 m in X and Z", "12-19 live run: Qwen scaled a Plane (12,12,1) and got a strip"),
            ("create_object", "scale", "keep y 1", "same"),
            ("create_object", "scale", "quad", "the alternative that faces Z"),
            ("modify_object", "scale", "10x10 m in X and Z", "same hint where the model rescales"),
            ("run_csharp", "", "sharedMaterial", "12-19 live run: renderer.material in edit mode leaked a material (console error)"),
            ("create_object", "parent", "empty", "12-19 6000.7.1f1 run: palm leaves parented to a stretched trunk came out as slivers"),
            ("create_object", "parent", "local", "same run: a point light given a world position under a parent landed 5 m above the lamp"),
            ("create_object", "emission", "#rrggbb", "same run: the lamp room was a plain yellow cube with no glow"),
            ("modify_object", "emission", "#rrggbb", "glow can be added later"),
            ("guide", "", "lighting-and-sky", "the guide list is in the tool description, so the model sees what exists"),
        };

        public static void Run()
        {
            var fails = new List<string>();
            var tools = new Dictionary<string, Dictionary<string, object>>();
            foreach (Dictionary<string, object> t in LocalTools.Schemas())
            {
                var f = (Dictionary<string, object>)t["function"];
                tools[(string)f["name"]] = f;
            }
            foreach (var c in Checks)
            {
                if (!tools.TryGetValue(c.tool, out var f)) { fails.Add($"{c.tool}: tool missing"); continue; }
                string text;
                if (c.field == "") text = Json.GetStr(f, "description", "");
                else
                {
                    var props = (Dictionary<string, object>)((Dictionary<string, object>)f["parameters"])["properties"];
                    text = props.TryGetValue(c.field, out var p) ? Json.GetStr((Dictionary<string, object>)p, "description", "") : "";
                }
                var ok = text.IndexOf(c.must, StringComparison.OrdinalIgnoreCase) >= 0;
                Debug.Log($"[PromptChecks] {(ok ? "PASS" : "FAIL")} {c.tool}{(c.field == "" ? "" : "." + c.field)} has \"{c.must}\" ({c.why})");
                if (!ok) fails.Add($"{c.tool}.{c.field}: no \"{c.must}\"");
            }
            Debug.Log($"[PromptChecks] {Checks.Length - fails.Count}/{Checks.Length} passed");
            EditorApplication.Exit(fails.Count == 0 ? 0 : 1);
        }
    }
}
