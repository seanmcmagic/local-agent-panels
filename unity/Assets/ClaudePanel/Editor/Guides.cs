// Guides.cs — short how-to pages the agent reads on demand with the `guide` tool
// (the Blender panel's skills/*.md idea, same file shape). Each page is Assets/ClaudePanel/Guides/<name>.md
// and its first line reads "# name: one-line summary". Plain file reads, so any thread may call this.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;

namespace ClaudePanel
{
    public static class Guides
    {
        static string _dir;

        /// <summary>Guides folder: next to Editor/, found from this file's own path (works in Assets and Packages).</summary>
        public static string Dir => _dir ?? (_dir = Locate());

        static string Locate([CallerFilePath] string self = "")
        {
            try
            {
                var editor = Path.GetDirectoryName(Path.GetFullPath(self));
                var d = Path.Combine(Path.GetDirectoryName(editor) ?? editor, "Guides");
                if (Directory.Exists(d)) return d;
            }
            catch { /* fall through */ }
            var fallback = Path.GetFullPath(Path.Combine("Assets", "ClaudePanel", "Guides"));
            return fallback;
        }

        /// <summary>name -> (summary, path), sorted by name.</summary>
        public static SortedDictionary<string, (string summary, string path)> All()
        {
            var found = new SortedDictionary<string, (string, string)>();
            if (!Directory.Exists(Dir)) return found;
            foreach (var f in Directory.GetFiles(Dir, "*.md"))
            {
                string head;
                using (var r = new StreamReader(f)) head = (r.ReadLine() ?? "").TrimStart('#', ' ').Trim();
                var i = head.IndexOf(':');
                found[Path.GetFileNameWithoutExtension(f).ToLowerInvariant()] = (i >= 0 ? head.Substring(i + 1).Trim() : head, f);
            }
            return found;
        }

        public static string Index() =>
            string.Join("; ", All().Select(kv => $"{kv.Key} ({kv.Value.summary})"));

        public static (bool ok, string text) Read(string name)
        {
            var all = All();
            if (all.Count == 0) return (false, "No guides installed (folder " + Dir + " is missing).");
            if (string.IsNullOrWhiteSpace(name))
                return (true, "Guides (read one with guide name=...):\n" + string.Join("\n", all.Select(kv => $"- {kv.Key}: {kv.Value.summary}")));
            var key = name.Trim().ToLowerInvariant();
            if (key.EndsWith(".md")) key = key.Substring(0, key.Length - 3);
            if (!all.TryGetValue(key, out var g))
            {
                var near = all.Keys.FirstOrDefault(k => k.Contains(key) || key.Contains(k));
                if (near == null) return (false, $"No guide called '{name}'. Guides: {string.Join(", ", all.Keys)}");
                g = all[near];
            }
            return (true, File.ReadAllText(g.path));
        }
    }
}
