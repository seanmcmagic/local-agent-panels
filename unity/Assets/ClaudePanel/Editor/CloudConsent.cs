// Cloud consent card (shared/agent-core README, "Cloud consent card"): shown the first time the user switches to a
// cloud backend, once per provider. Local backends never show it. The choice is stored per provider in this user's
// EditorPrefs (never in the repo) as { provider, choice: use|stay, at }, and every cloud run writes it into its
// results as "consent". A cloud run with no "use" record does not start (LESSONS 8: a script that switches the
// backend must not slip past the card).
using System;
using System.Collections.Generic;
using UnityEditor;

namespace ClaudePanel
{
    public static class CloudConsent
    {
        static string Key(string provider) => "ClaudePanel.Consent." + provider;

        /// <summary>The stored record, or null when the card was never answered. Main thread only (EditorPrefs).</summary>
        public static Dictionary<string, object> Get(string provider)
        {
            var raw = EditorPrefs.GetString(Key(provider), "");
            if (raw.Length == 0) return null;
            try { return Json.Parse(raw) as Dictionary<string, object>; } catch { return null; }
        }

        public static bool Agreed(string provider) => Json.GetStr(Get(provider) ?? new Dictionary<string, object>(), "choice", "") == "use";

        public static Dictionary<string, object> Set(string provider, string choice)
        {
            var rec = new Dictionary<string, object>
            {
                ["provider"] = provider,
                ["choice"] = choice,
                ["at"] = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"),
            };
            EditorPrefs.SetString(Key(provider), Json.Write(rec));
            return rec;
        }

        /// <summary>Tests only: put a provider's record back the way it was (null = no record).</summary>
        public static void Restore(string provider, string rawOrNull)
        {
            if (string.IsNullOrEmpty(rawOrNull)) EditorPrefs.DeleteKey(Key(provider));
            else EditorPrefs.SetString(Key(provider), rawOrNull);
        }

        public static string Raw(string provider) => EditorPrefs.GetString(Key(provider), "");

        public static string ProviderName(string provider) => provider == LocalAgent.BackendClaude ? "Claude" : provider;

        /// <summary>The card's sentences in the spec's order. Claude Code runs on the user's plan: consent_cost_plan.</summary>
        public static (string title, string[] body, string use, string stay, string change) Text(string provider)
        {
            var name = ("provider", (object)ProviderName(provider));
            var link = ("results_link", (object)AgentCore.T("consent_results_link"));   // plain words until the results page exists
            return (
                AgentCore.T("consent_title", name),
                new[]
                {
                    AgentCore.T("consent_data", name),
                    AgentCore.T("consent_cost_plan", name),
                    AgentCore.T("consent_quality", name, link),
                    AgentCore.T("consent_local", name),
                },
                AgentCore.T("consent_use", name),
                AgentCore.T("consent_stay", name),
                AgentCore.T("consent_change", name));
        }
    }
}
