// Json.cs — a minimal JSON reader/writer.
//
// Unity ships JsonUtility, which requires a [Serializable] class per shape and
// cannot represent an arbitrary argument bag. Command args are exactly that, so
// a small hand-rolled parser is the honest option. ~150 lines, no dependency.

using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace ClaudePanel
{
    public static class Json
    {
        // ------------------------------------------------------------- writing

        public static string Str(string s)
        {
            if (s == null) return "null";
            var sb = new StringBuilder(s.Length + 2);
            sb.Append('"');
            foreach (var c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
            return sb.ToString();
        }

        public static string Num(double d) => d.ToString("R", CultureInfo.InvariantCulture);

        /// <summary>Serialise strings, numbers, bools, null, dictionaries and lists.</summary>
        public static string Write(object v)
        {
            var sb = new StringBuilder();
            WriteTo(sb, v);
            return sb.ToString();
        }

        static void WriteTo(StringBuilder sb, object v)
        {
            switch (v)
            {
                case null: sb.Append("null"); break;
                case string s: sb.Append(Str(s)); break;
                case bool b: sb.Append(b ? "true" : "false"); break;
                case double d: sb.Append(Num(d)); break;
                case float f: sb.Append(Num(f)); break;
                case int n: sb.Append(n.ToString(CultureInfo.InvariantCulture)); break;
                case long n: sb.Append(n.ToString(CultureInfo.InvariantCulture)); break;
                case IDictionary<string, object> d:
                    sb.Append('{');
                    var first = true;
                    foreach (var kv in d)
                    {
                        if (!first) sb.Append(',');
                        first = false;
                        sb.Append(Str(kv.Key)).Append(':');
                        WriteTo(sb, kv.Value);
                    }
                    sb.Append('}');
                    break;
                case System.Collections.IEnumerable list:
                    sb.Append('[');
                    var f1 = true;
                    foreach (var item in list)
                    {
                        if (!f1) sb.Append(',');
                        f1 = false;
                        WriteTo(sb, item);
                    }
                    sb.Append(']');
                    break;
                default: sb.Append(Str(v.ToString())); break;
            }
        }

        // ------------------------------------------------------------- reading

        public static object Parse(string text)
        {
            int i = 0;
            var v = ParseValue(text, ref i);
            return v;
        }

        static void Ws(string s, ref int i)
        {
            while (i < s.Length && char.IsWhiteSpace(s[i])) i++;
        }

        static object ParseValue(string s, ref int i)
        {
            Ws(s, ref i);
            if (i >= s.Length) return null;
            switch (s[i])
            {
                case '{': return ParseObject(s, ref i);
                case '[': return ParseArray(s, ref i);
                case '"': return ParseString(s, ref i);
                case 't': i += 4; return true;
                case 'f': i += 5; return false;
                case 'n': i += 4; return null;
                default: return ParseNumber(s, ref i);
            }
        }

        static Dictionary<string, object> ParseObject(string s, ref int i)
        {
            var d = new Dictionary<string, object>();
            i++; // {
            Ws(s, ref i);
            if (i < s.Length && s[i] == '}') { i++; return d; }
            while (i < s.Length)
            {
                Ws(s, ref i);
                var key = ParseString(s, ref i);
                Ws(s, ref i);
                if (i < s.Length && s[i] == ':') i++;
                d[key] = ParseValue(s, ref i);
                Ws(s, ref i);
                if (i < s.Length && s[i] == ',') { i++; continue; }
                if (i < s.Length && s[i] == '}') { i++; break; }
                break;
            }
            return d;
        }

        static List<object> ParseArray(string s, ref int i)
        {
            var l = new List<object>();
            i++; // [
            Ws(s, ref i);
            if (i < s.Length && s[i] == ']') { i++; return l; }
            while (i < s.Length)
            {
                l.Add(ParseValue(s, ref i));
                Ws(s, ref i);
                if (i < s.Length && s[i] == ',') { i++; continue; }
                if (i < s.Length && s[i] == ']') { i++; break; }
                break;
            }
            return l;
        }

        static string ParseString(string s, ref int i)
        {
            var sb = new StringBuilder();
            if (i < s.Length && s[i] == '"') i++;
            while (i < s.Length && s[i] != '"')
            {
                if (s[i] == '\\' && i + 1 < s.Length)
                {
                    i++;
                    switch (s[i])
                    {
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'u':
                            var hex = s.Substring(i + 1, 4);
                            sb.Append((char)Convert.ToInt32(hex, 16));
                            i += 4;
                            break;
                        default: sb.Append(s[i]); break;
                    }
                    i++;
                }
                else sb.Append(s[i++]);
            }
            i++; // closing quote
            return sb.ToString();
        }

        static object ParseNumber(string s, ref int i)
        {
            int start = i;
            while (i < s.Length && (char.IsDigit(s[i]) || s[i] == '-' || s[i] == '+' ||
                                    s[i] == '.' || s[i] == 'e' || s[i] == 'E')) i++;
            var sub = s.Substring(start, i - start);
            return double.TryParse(sub, NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? d : 0d;
        }

        // ------------------------------------------------------------- helpers

        public static string GetStr(Dictionary<string, object> d, string k, string dflt = null) =>
            d != null && d.TryGetValue(k, out var v) && v != null ? v.ToString() : dflt;

        public static int GetInt(Dictionary<string, object> d, string k, int dflt) =>
            d != null && d.TryGetValue(k, out var v) && v is double n ? (int)n : dflt;

        public static bool GetBool(Dictionary<string, object> d, string k, bool dflt = false) =>
            d != null && d.TryGetValue(k, out var v) && v is bool b ? b : dflt;
    }

    /// <summary>Parses the bridge's /poll reply into commands.</summary>
    public static class Commands
    {
        public struct Command
        {
            public string id, op;
            public Dictionary<string, object> args;
        }

        public static List<Command> Parse(string body)
        {
            var outp = new List<Command>();
            if (string.IsNullOrEmpty(body)) return outp;
            if (!(Json.Parse(body) is Dictionary<string, object> root)) return outp;
            if (!root.TryGetValue("commands", out var raw) || !(raw is List<object> list)) return outp;
            foreach (var item in list)
            {
                if (!(item is Dictionary<string, object> c)) continue;
                outp.Add(new Command
                {
                    id = Json.GetStr(c, "id", ""),
                    op = Json.GetStr(c, "op", ""),
                    args = c.TryGetValue("args", out var a) ? a as Dictionary<string, object> : null,
                });
            }
            return outp;
        }
    }
}
