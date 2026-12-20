// PendingAttach.cs — attach a component whose script the agent wrote during this run.
//
// A new .cs in Assets only becomes a type after Unity compiles it and reloads the domain, and a reload in the
// middle of a run kills the agent's thread (LocalAgent logs "interrupted: scripts recompiled"). So LocalAgent
// holds reloads off while a run is busy (EditorApplication.LockReloadAssemblies), and modify_object's
// add_component, asked for a script that exists but is not compiled yet, queues it here. After the run ends,
// Unity compiles and reloads; this class (InitializeOnLoad) adds the queued components. SessionState survives
// the reload.
using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace ClaudePanel
{
    [InitializeOnLoad]
    public static class PendingAttach
    {
        const string Key = "ClaudePanel.PendingAttach";
        public const string DoneKey = "ClaudePanel.PendingAttach.Done";

        static PendingAttach() { EditorApplication.delayCall += Apply; }

        /// <summary>The script asset path that declares a MonoBehaviour named typeName, when it is not compiled yet.</summary>
        public static string UncompiledScript(string typeName)
        {
            foreach (var guid in AssetDatabase.FindAssets(typeName + " t:MonoScript", new[] { "Assets" }))
            {
                var path = AssetDatabase.GUIDToAssetPath(guid);
                if (!System.IO.Path.GetFileNameWithoutExtension(path).Equals(typeName, StringComparison.Ordinal)) continue;
                var ms = AssetDatabase.LoadAssetAtPath<MonoScript>(path);
                if (ms != null && ms.GetClass() == null) return path;
            }
            // Written this run but not imported yet (no Refresh): the file is there, the asset is not.
            foreach (var f in System.IO.Directory.GetFiles("Assets", typeName + ".cs", System.IO.SearchOption.AllDirectories))
                return f.Replace('\\', '/');
            return null;
        }

        public static void Queue(GameObject go, string typeName)
        {
            var lines = Lines();
            lines.Add(Path(go) + "|" + typeName);
            SessionState.SetString(Key, string.Join("\n", lines.Distinct()));
        }

        public static void Clear() => SessionState.EraseString(Key);

        public static List<string> Lines() =>
            SessionState.GetString(Key, "").Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries).ToList();

        static void Apply()
        {
            var lines = Lines();
            if (lines.Count == 0) return;
            if (EditorApplication.isCompiling || EditorApplication.isUpdating) { EditorApplication.delayCall += Apply; return; }
            SessionState.EraseString(Key);
            var done = new List<string>();
            foreach (var line in lines)
            {
                var bar = line.LastIndexOf('|');
                if (bar < 0) continue;
                string objPath = line.Substring(0, bar), typeName = line.Substring(bar + 1);
                var go = FindByPath(objPath);
                var type = TypeByName(typeName);
                if (go == null) done.Add($"could not add {typeName}: '{objPath}' is gone");
                else if (type == null) done.Add($"could not add {typeName} to '{objPath}': the script did not compile (read the console)");
                else if (go.GetComponent(type) != null) done.Add($"'{objPath}' already has {typeName}");
                else
                {
                    Undo.AddComponent(go, type);
                    EditorSceneManager.MarkSceneDirty(go.scene);
                    done.Add($"added {typeName} to '{objPath}'");
                }
            }
            var msg = "After Unity compiled the new scripts: " + string.Join("; ", done) + ".";
            SessionState.SetString(DoneKey, msg);
            Debug.Log("[ClaudePanel] " + msg);
            LocalAgent.Note(msg);
        }

        static Type TypeByName(string name)
        {
            foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
            {
                Type t;
                try { t = asm.GetTypes().FirstOrDefault(x => typeof(Component).IsAssignableFrom(x) && (x.Name == name || x.FullName == name)); }
                catch { continue; }
                if (t != null) return t;
            }
            return null;
        }

        static string Path(GameObject go)
        {
            var t = go.transform;
            var s = t.name;
            while (t.parent != null) { t = t.parent; s = t.name + "/" + s; }
            return s;
        }

        static GameObject FindByPath(string path)
        {
            var parts = path.Split('/');
            foreach (var root in UnityEngine.SceneManagement.SceneManager.GetActiveScene().GetRootGameObjects())
            {
                if (root.name != parts[0]) continue;
                var t = root.transform;
                for (int i = 1; i < parts.Length && t != null; i++) t = t.Find(parts[i]);
                if (t != null) return t.gameObject;
            }
            return null;
        }
    }
}
