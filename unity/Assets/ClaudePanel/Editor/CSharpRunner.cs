// CSharpRunner.cs — run a C# snippet inside the editor without a domain reload.
//
// Unity has no eval. Writing a .cs into Assets would trigger a recompile + domain
// reload (seconds, and it kills the agent thread). Instead the snippet is compiled
// OUT OF PROCESS with the compiler Unity already ships
// (Data/NetCoreRuntime/dotnet.exe, or Data/DotNetSdk/dotnet.exe on 6000.7, + Data/DotNetSdk/sdk/*/Roslyn/bincore/csc.dll)
// against the assemblies this editor has loaded, into Temp/, then loaded from bytes
// with Assembly.Load and invoked on the main thread. Nothing is written to Assets and
// no Roslyn DLL enters the editor's domain. Each run leaves one small assembly loaded
// until the next domain reload.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ClaudePanel
{
    public static class CSharpRunner
    {
        public struct Outcome
        {
            public bool Ok, Refused;
            public string Output;
            public double CompileMs, RunMs;
        }

        // Code that reaches outside the editor. Refused unless "Allow system access" is on.
        static readonly Regex Blocked = new Regex(
            @"\b(System\.Diagnostics\.Process|Process\s*\.\s*Start|ProcessStartInfo|System\.Net|HttpClient|WebClient|" +
            @"UnityWebRequest|Socket|File\s*\.\s*Delete|Directory\s*\.\s*Delete|FileUtil\s*\.\s*Delete|" +
            @"AssetDatabase\s*\.\s*(DeleteAsset|MoveAssetToTrash)|DllImport|Registry|Environment\s*\.\s*Exit|" +
            @"EditorApplication\s*\.\s*Exit)\b");

        static readonly Regex ErrLine = new Regex(@"^\s*(?:snippet)?\((\d+),\d+\)\s*:\s*(?:error|warning)");

        /// <summary>Quote the failing line after each error, so the model sees what it wrote (LESSONS 2).</summary>
        static string NameLines(string err, string body)
        {
            var lines = body.Replace("\r", "").Split('\n');
            var sb = new StringBuilder();
            foreach (var l in err.Replace("\r", "").Split('\n'))
            {
                sb.AppendLine(l);
                var m = ErrLine.Match(l);
                if (m.Success && int.TryParse(m.Groups[1].Value, out var n) && n >= 1 && n <= lines.Length)
                    sb.AppendLine($"    (line {n}: {ClaudeBridge.Trim(lines[n - 1].Trim(), 160)})");
            }
            return sb.ToString().TrimEnd();
        }

        static readonly Regex UsingLine = new Regex(@"^\s*using\s+(static\s+)?[\w.]+\s*(=\s*[\w.<>]+\s*)?;\s*$", RegexOptions.Multiline);

        static int _n;
        public static double LastCompileMs { get; private set; }

        public static Outcome Run(string code, bool allowSystem, string extraFlags = null)
        {
            if (string.IsNullOrWhiteSpace(code))
                return new Outcome { Output = "No code given." };
            if (!allowSystem && Blocked.IsMatch(code))
                return new Outcome
                {
                    Refused = true,
                    Output = "Refused: this code reaches outside Unity (process, network or file deletion: '" +
                             Blocked.Match(code).Value + "'). Ask the user to turn on 'Allow system access' in the panel settings.",
                };

            var usings = string.Join("\n", UsingLine.Matches(code).Cast<Match>().Select(m => m.Value.Trim()));
            var body = UsingLine.Replace(code, "");
            var cls = "__McpSnippet_" + DateTime.Now.Ticks + "_" + (++_n);
            var src =
                "using System; using System.Linq; using System.Collections.Generic; using System.Text;\n" +
                "using UnityEngine; using UnityEditor; using UnityEngine.SceneManagement; using UnityEditor.SceneManagement;\n" +
                "using Object = UnityEngine.Object;\n" + usings + "\n" +
                "public static class " + cls + " {\n" +
                "  public static void Run(StringBuilder __out) {\n" +
                "    void print(object o) { __out.AppendLine(o == null ? \"null\" : o.ToString()); }\n" +
                "#line 1 \"snippet\"\n" + body + "\n" +
                "#line default\n" +
                "  }\n}\n";

            var proj = Directory.GetParent(Application.dataPath).FullName;
            var dir = Path.Combine(proj, "Temp", "ClaudePanel", "csharp");
            Directory.CreateDirectory(dir);
            var csPath = Path.Combine(dir, cls + ".cs");
            var dllPath = Path.Combine(dir, cls + ".dll");
            File.WriteAllText(csPath, src);

            var sw = Stopwatch.StartNew();
            var err = Compile(csPath, dllPath, dir, extraFlags);
            var compileMs = sw.Elapsed.TotalMilliseconds;
            LastCompileMs = compileMs;
            if (err != null)
                return new Outcome { Output = "COMPILE ERROR (line numbers count from your first line):\n" + NameLines(err, body), CompileMs = compileMs };

            var outp = new StringBuilder();
            sw.Restart();
            try
            {
                var asm = Assembly.Load(File.ReadAllBytes(dllPath));
                asm.GetType(cls).GetMethod("Run").Invoke(null, new object[] { outp });
                if (!EditorApplication.isPlaying) EditorSceneManager.MarkSceneDirty(SceneManager.GetActiveScene());
            }
            catch (TargetInvocationException e)
            {
                var ie = e.InnerException ?? e;
                return new Outcome
                {
                    Output = ClaudeBridge.Trim(outp.ToString(), 2000) + "\nERROR: " + ie.GetType().Name + ": " + ie.Message +
                             "\n" + ClaudeBridge.Trim(ie.StackTrace, 600),
                    CompileMs = compileMs,
                    RunMs = sw.Elapsed.TotalMilliseconds,
                };
            }
            finally
            {
                try { File.Delete(csPath); File.Delete(dllPath); } catch { /* Temp is cleared by Unity anyway */ }
            }
            var text = outp.ToString();
            return new Outcome
            {
                Ok = true,
                Output = (text.Length > 4000 ? text.Substring(text.Length - 4000) : text).Length > 0 ? text : "(ran, printed nothing)",
                CompileMs = compileMs,
                RunMs = sw.Elapsed.TotalMilliseconds,
            };
        }

        /// <summary>Compile a whole source file (a MonoBehaviour from a guide) without loading it. Null = it compiles.</summary>
        public static string CompileSource(string source, string extraFlags = null)
        {
            var proj = Directory.GetParent(Application.dataPath).FullName;
            var dir = Path.Combine(proj, "Temp", "ClaudePanel", "csharp");
            Directory.CreateDirectory(dir);
            var name = "__McpCheck_" + DateTime.Now.Ticks + "_" + (++_n);
            var cs = Path.Combine(dir, name + ".cs");
            var dll = Path.Combine(dir, name + ".dll");
            File.WriteAllText(cs, source);
            try { return Compile(cs, dll, dir, extraFlags); }
            finally { try { File.Delete(cs); File.Delete(dll); } catch { /* Temp */ } }
        }

        static string Compile(string csPath, string dllPath, string dir, string extraFlags = null)
        {
            var data = EditorApplication.applicationContentsPath;
            var exe = Application.platform == RuntimePlatform.WindowsEditor ? "dotnet.exe" : "dotnet";
            // 6000.5/6000.6 ship Data/NetCoreRuntime/dotnet; 6000.7 keeps only Data/DotNetSdk/dotnet.
            var dotnet = new[] { Path.Combine(data, "NetCoreRuntime", exe), Path.Combine(data, "DotNetSdk", exe) }
                .FirstOrDefault(File.Exists) ?? Path.Combine(data, "NetCoreRuntime", exe);
            var sdk = Path.Combine(data, "DotNetSdk", "sdk");
            // Newest SDK by version, not by name ("10.0.303" sorts before "8.0.318" as text).
            var csc = Directory.Exists(sdk)
                ? Directory.GetDirectories(sdk)
                    .OrderByDescending(d => Version.TryParse(Path.GetFileName(d), out var v) ? v : new Version(0, 0))
                    .Select(d => Path.Combine(d, "Roslyn", "bincore", "csc.dll")).FirstOrDefault(File.Exists)
                : null;
            if (!File.Exists(dotnet) || csc == null)
                return $"Unity's bundled C# compiler was not found (looked for {dotnet} and {sdk}/*/Roslyn/bincore/csc.dll).";

            var refs = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var a in AppDomain.CurrentDomain.GetAssemblies())
            {
                if (a.IsDynamic) continue;
                string loc;
                try { loc = a.Location; } catch { continue; }
                if (string.IsNullOrEmpty(loc) || !File.Exists(loc)) continue;
                var name = a.GetName().Name;
                if (name.StartsWith("__McpSnippet")) continue;
                if (!refs.ContainsKey(name)) refs[name] = loc;
            }

            var rsp = new StringBuilder();
            rsp.AppendLine("-nologo -noconfig -nostdlib+ -target:library -langversion:latest -optimize- -warn:0 -utf8output");
            if (!string.IsNullOrEmpty(extraFlags)) rsp.AppendLine(extraFlags);   // GuideChecks: obsolete API = error
            rsp.AppendLine("-out:\"" + dllPath + "\"");
            foreach (var r in refs.Values) rsp.AppendLine("-r:\"" + r + "\"");
            rsp.AppendLine("\"" + csPath + "\"");
            var rspPath = Path.ChangeExtension(csPath, ".rsp");
            File.WriteAllText(rspPath, rsp.ToString());

            var psi = new ProcessStartInfo(dotnet, "\"" + csc + "\" @\"" + rspPath + "\"")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                WorkingDirectory = dir,
            };
            psi.EnvironmentVariables["DOTNET_CLI_TELEMETRY_OPTOUT"] = "1";
            psi.EnvironmentVariables["DOTNET_NOLOGO"] = "1";
            using (var p = Process.Start(psi))
            {
                var stdout = p.StandardOutput.ReadToEndAsync();
                var stderr = p.StandardError.ReadToEndAsync();
                if (!p.WaitForExit(90000))
                {
                    try { p.Kill(); } catch { /* gone */ }
                    return "The compiler did not finish in 90 s.";
                }
                try { File.Delete(rspPath); } catch { /* fine */ }
                if (p.ExitCode == 0 && File.Exists(dllPath)) return null;
                var lines = (stdout.Result + "\n" + stderr.Result).Split('\n')
                    .Select(l => l.Trim()).Where(l => l.Contains("error")).Distinct().Take(12)
                    .Select(l => Regex.Replace(l, @"^.*?snippet\(", "("));
                var msg = string.Join("\n", lines);
                return msg.Length > 0 ? msg : ClaudeBridge.Trim(stdout.Result + stderr.Result, 1500);
            }
        }
    }
}
