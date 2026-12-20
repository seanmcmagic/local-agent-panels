// C# port of shared/agent-core/compact.mjs: context presets, the working budget, the 75% compaction trigger,
// the compacted history and the plain-words notice. The text comes from prompts.json, so every panel says the
// same thing: shared/agent-core/prompts.json when the repo is next to this package, else the copy bundled in
// AgentCore/prompts.json (keep it in step with the shared file).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;

namespace ClaudePanel
{
    public static class AgentCore
    {
        public struct Preset { public string Id, Label; public int Tokens; }   // Tokens 0 = the server's whole window

        public static readonly Preset[] Presets =
        {
            new Preset { Id = "small", Label = "Small", Tokens = 16384 },
            new Preset { Id = "medium", Label = "Medium", Tokens = 65536 },   // default: room for a build, keeps VRAM for the viewport
            new Preset { Id = "large", Label = "Large", Tokens = 114688 },
            new Preset { Id = "max", Label = "Max", Tokens = 0 },
        };
        public const string DefaultPreset = "medium";
        public const double CompactAt = 0.75;

        /// <summary>The working budget: the preset, never more than the server's own window. 0 = unknown (no compaction).</summary>
        public static int ContextBudget(string presetId, int serverCtx)
        {
            int server = serverCtx > 0 ? serverCtx : int.MaxValue;
            int tokens;
            if (int.TryParse(presetId, out var n) && n > 0) tokens = n;   // a plain token count works too (tests)
            else
            {
                var p = Presets.FirstOrDefault(x => x.Id == presetId);
                if (p.Id == null) p = Presets.First(x => x.Id == DefaultPreset);
                tokens = p.Tokens > 0 ? p.Tokens : int.MaxValue;
            }
            var t = Math.Min(tokens, server);
            return t == int.MaxValue ? 0 : t;
        }

        public static bool ShouldCompact(int used, int budget, double at = CompactAt) => budget > 0 && used >= budget * at;

        /// <summary>Reply limit: up to cap, never more than the room left in the budget (floor 2048).</summary>
        public static int ReplyLimit(int cap, int budget, int used) =>
            budget <= 0 ? cap : Math.Max(2048, Math.Min(cap, budget - used - 1024));

        static readonly Regex Done = new Regex(@"^\s*[-*\d.)]*\s*\[[xX]\]", RegexOptions.Multiline);
        static readonly Regex Open = new Regex(@"^\s*[-*\d.)]*\s*\[ \]", RegexOptions.Multiline);

        public static (int done, int total) StageCount(string progress)
        {
            progress = progress ?? "";
            int d = Done.Matches(progress).Count, o = Open.Matches(progress).Count;
            return (d, d + o);
        }

        // Stage-stall guard (LESSONS 10): rounds since the last new [x]. Rewording the note does not reset it, a
        // note with no stages is left out, and the state is per request.
        public const int StageWarnAt = 25, StageStopAt = 50;
        public class StallGuard { public int Done = -1, Since, Rounds; public bool Warned; }

        public static string StageStall(string progress, StallGuard g, int round, int warnAt = StageWarnAt, int stopAt = StageStopAt)
        {
            var (done, total) = StageCount(progress);
            if (total == 0) return "ok";
            if (g.Done != done) { g.Done = done; g.Since = round; g.Warned = false; g.Rounds = 0; return "ok"; }
            g.Rounds = round - g.Since;
            if (g.Rounds >= stopAt) return "stop";
            if (g.Rounds >= warnAt && !g.Warned) { g.Warned = true; return "warn"; }
            return "ok";
        }

        /// <summary>{n}, {stage}, {total} for the stage_stall sentences.</summary>
        public static (string k, object v)[] StallVars(string progress, StallGuard g)
        {
            var (done, total) = StageCount(progress);
            return new (string, object)[] { ("n", g.Rounds), ("stage", Math.Min(done + 1, total)), ("total", total) };
        }

        static string Clip(string s, int n) { s = s ?? ""; return s.Length > n ? s.Substring(0, n - 1) + "…" : s; }

        /// <summary>The system prompt and ONE user message carrying everything needed to go on.</summary>
        public static List<Dictionary<string, object>> CompactMessages(string system, string request, string progress,
            string state, IList<string> recent, string kind = "compacted")
        {
            var parts = new List<string>
            {
                kind == "continue" ? T("continue_header") : T("compacted_header"),
                "", T("original_request"), Clip(request, 6000),
                "", T("progress_heading"), string.IsNullOrWhiteSpace(progress) ? T("no_progress") : Clip(progress.Trim(), 6000),
            };
            if (!string.IsNullOrEmpty(state)) parts.AddRange(new[] { "", T("state_heading"), Clip(state, 8000) });
            if (recent != null && recent.Count > 0)
            {
                parts.Add(""); parts.Add(T("recent_heading"));
                parts.AddRange(recent.Skip(Math.Max(0, recent.Count - 3)).Select(r => "- " + Clip(r, 800)));
            }
            parts.Add(""); parts.Add(T("continue_line"));
            return new List<Dictionary<string, object>>
            {
                new Dictionary<string, object> { ["role"] = "system", ["content"] = system },
                new Dictionary<string, object> { ["role"] = "user", ["content"] = string.Join("\n", parts) },
            };
        }

        public static string CompactNotice(string progress, string kind = "compacted")
        {
            var (done, total) = StageCount(progress);
            var where = total > 0 ? $"stage {Math.Min(done + 1, total)} of {total}" : "where it left off";
            return kind == "continue" ? $"New session, continuing from {where}." : $"Compacted the conversation, continuing from {where}.";
        }

        // ------------------------------------------------------------------ prompts.json

        static Dictionary<string, object> _text;
        public static string TextSource { get; private set; } = "built-in";

        /// <summary>Load prompts.json. Call once on the main thread (or any thread: it only reads files).</summary>
        public static void Load([CallerFilePath] string here = "")
        {
            var dir = Path.GetDirectoryName(here) ?? "";
            var candidates = new[]
            {
                Environment.GetEnvironmentVariable("CMCP_AGENT_CORE") is string env && env.Length > 0 ? Path.Combine(env, "prompts.json") : null,
                // repo layout: <repo>/unity/Assets/ClaudePanel/Editor -> <repo>/shared/agent-core
                Path.GetFullPath(Path.Combine(dir, "..", "..", "..", "..", "shared", "agent-core", "prompts.json")),
                Path.Combine(dir, "AgentCore", "prompts.json"),
            };
            foreach (var c in candidates)
            {
                if (c == null || !File.Exists(c)) continue;
                try
                {
                    if (Json.Parse(File.ReadAllText(c)) is Dictionary<string, object> d) { _text = d; TextSource = c; return; }
                }
                catch { /* try the next one */ }
            }
        }

        // Fallbacks match prompts.json as of 2026-12-19, so a broken install still compacts sensibly.
        static readonly Dictionary<string, string> Fallback = new Dictionary<string, string>
        {
            ["progress_rule"] = "For any build bigger than a few objects, keep a progress note with the progress tool: the goal, the stage list with [x] for done and [ ] for not done, the current stage, known bugs, and the key object and script names. Write it before you start, and tick a stage [x] as soon as it is done. If the conversation is compacted, this note is what you continue from.",
            ["compacted_header"] = "The conversation was compacted to save context. Continue the same task from where you were; do not start over.",
            ["continue_header"] = "This is a new session continuing earlier work. The scene is still there. Continue from the progress note; do not start over.",
            ["original_request"] = "Original request:",
            ["progress_heading"] = "Progress note (written by you):",
            ["no_progress"] = "(You had not written a progress note yet. Read the scene first, then write one with the progress tool.)",
            ["state_heading"] = "Current state:",
            ["recent_heading"] = "Your last tool results:",
            ["continue_line"] = "Continue with the next unfinished stage.",
            ["split_rule"] = "Send code in pieces: keep each code call under about 150 lines. Several small calls are easier to check and to watch than one long one.",
            ["cutoff"] = "Your last reply was cut off at the {max_tokens}-token output limit, so the tool call was not run. Split the work: send the code in smaller calls, each under about 150 lines.",
            ["cutoff_notice"] = "That step was too long for one reply, so the model is splitting it up.",
            ["same_error"] = "This is the same error {n} times in a row. Do not send the same code again: read the error, check that what you call really exists, and try a different way.",
            ["stuck_notice"] = "The model kept hitting the same error, so the panel stopped this turn. Try a follow-up.",
            ["progress_reminder"] = "(Reminder: if you finished a stage, tick it [x] in your progress note with the progress tool now.)",
            ["consent_title"] = "Use {provider} instead of a local model?",
            ["consent_data"] = "Your prompts, scene data and screenshots are sent to {provider}. They leave this computer.",
            ["consent_cost"] = "It uses your own {provider} plan or credit. A build like this costs roughly {cost}.",
            ["consent_quality"] = "Expect a big jump in quality. Frontier models like Opus 5.5 and Fable 5.2 usually build richer, more polished games than local models on the same prompt. Compare the two on the {results_link}. They follow their providers' rules, though: ask for a famous character and you may get a spectacular original hero instead. (They'll make you something to marvel at, just not Marvel.)",
            ["consent_results_link"] = "results page",
            ["consent_local"] = "Local models run on your own machine, with no provider rules and no cost per build.",
            ["consent_use"] = "Use {provider}",
            ["consent_stay"] = "Stay local",
            ["consent_change"] = "You can change this any time in settings.",
            ["consent_cost_plan"] = "It uses your own {provider} plan's usage limits; there is no charge per build.",
            ["stage_stall"] = "You have spent {n} rounds on stage {stage} of {total} without finishing it. Stop repeating the same approach: look at the scene, remove what isn't working, and try a simpler, standard way. If the stage is good enough, tick it [x] and move on.",
            ["stage_stall_notice"] = "The model spent {n} rounds on stage {stage} of {total} without finishing it, so the panel stopped. Tell it how to go on, or accept the stage as it is.",
            ["progress_refresh"] = "Do not use tools. Rewrite your progress note so it is true right now: put [x] on every stage that is already done (check the scene), update the current stage, known bugs and key names. Reply with only the note.",
        };

        static readonly Regex Placeholder = new Regex(@"\{(\w+)\}");

        /// <summary>prompts.json text with {name} placeholders filled (as fillText in compact.mjs); unknown ones stay.</summary>
        public static string T(string key, params (string k, object v)[] vars)
        {
            var t = T(key);
            if (vars.Length == 0) return t;
            return Placeholder.Replace(t, m => { foreach (var (k, v) in vars) if (k == m.Groups[1].Value) return Convert.ToString(v); return m.Value; });
        }

        public static string T(string key)
        {
            if (_text != null && _text.TryGetValue(key, out var v) && v is string s) return s;
            return Fallback.TryGetValue(key, out var f) ? f : key;
        }
    }
}
