// LocalTools.cs — the eight tools the local model gets. All run on the main thread.
//
//   get_scene      hierarchy + components (reuses Ops.SceneInfo)
//   create_object  primitive / light / camera / empty with transform and colour
//   modify_object  transform, rename, parent, active, colour, add component, set
//                  "Component.member" values, delete
//   run_csharp     a C# snippet compiled out of process (CSharpRunner), for the rest
//   menu_item      any editor menu item (reuses Ops.Menu)
//   look           Scene view (or Game view) as a JPEG the model can see
//   guide          a how-to page from ../Guides/*.md (Guides.cs)
//   read_console   errors / warnings / logs (reuses ClaudeBridge.ReadConsole)
//
// mcp-unity's argument shapes were the model here; it is not a dependency (it needs a
// GUI editor and does not compile on 6000.5 unpatched). It has no "create primitive";
// create_object fills that gap.

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Object = UnityEngine.Object;

namespace ClaudePanel
{
    public static class LocalTools
    {
        public struct Result
        {
            public bool Ok;
            public string Text;          // what the model reads
            public string Summary;       // one line for the chat tick
            public string ImageDataUri;  // look only
            public string ImagePath;
        }

        static Result Ok(string text, string summary) => new Result { Ok = true, Text = text, Summary = summary };
        static Result Fail(string text, string summary) => new Result { Ok = false, Text = text, Summary = summary };

        // ---------------------------------------------------------- schemas

        static Dictionary<string, object> Obj(params (string k, object v)[] kv)
        {
            var d = new Dictionary<string, object>();
            foreach (var (k, v) in kv) d[k] = v;
            return d;
        }

        static Dictionary<string, object> P(string type, string desc) => Obj(("type", type), ("description", desc));

        static Dictionary<string, object> Vec(string desc) =>
            Obj(("type", "array"), ("items", Obj(("type", "number"))), ("description", desc));

        static Dictionary<string, object> Tool(string name, string desc, Dictionary<string, object> props, params string[] req)
        {
            var parameters = Obj(("type", "object"), ("properties", props));
            if (req.Length > 0) parameters["required"] = req.Cast<object>().ToList();
            return Obj(("type", "function"),
                ("function", Obj(("name", name), ("description", desc), ("parameters", parameters))));
        }

        public static List<object> Schemas() => new List<object>
        {
            Tool("get_scene", "List the open scene's hierarchy with each object's components, the selection and console counts.",
                Obj(("depth", P("integer", "How deep to list children (default 3)")))),
            Tool("create_object",
                "Create one object in the open scene. kind: cube, sphere, plane, cylinder, capsule, quad, empty, " +
                "directional_light, point_light, spot_light or camera. Several objects = several calls in one turn.",
                Obj(("kind", P("string", "What to create")),
                    ("name", P("string", "Object name")),
                    ("position", Vec("[x, y, z] metres, Y up")),
                    ("rotation", Vec("[x, y, z] euler degrees")),
                    ("scale", Vec("[x, y, z]. A plane is 10x10 m in X and Z and lies flat: scale x and z, keep y 1 (scale [3, 1, 3] = 30x30 m). A quad is 1x1 m facing Z.")),
                    ("color", P("string", "Colour as #rrggbb (material colour, or light colour for lights)")),
                    ("emission", P("string", "Glow colour #rrggbb for lamps, windows and screens: the surface shines in its own colour; it does not light other objects (add a point light for that)")),
                    ("intensity", P("number", "Light intensity (lights only)")),
                    ("look_at", P("string", "Face another object by name, e.g. aim a new camera at \"Cube\"")),
                    ("parent", P("string", "Name or path of a parent object. With a parent, position/rotation/scale are local to it and multiplied by its scale: group parts under an empty, not under a stretched primitive"))),
                "kind"),
            Tool("modify_object",
                "Change an existing object found by name or path (Parent/Child). Every field is optional. " +
                "properties sets component members, e.g. {\"Light.intensity\": 2, \"Rigidbody.mass\": 5, " +
                "\"Camera.fieldOfView\": 50}.",
                Obj(("name", P("string", "Object name or path")),
                    ("position", Vec("[x, y, z]")),
                    ("rotation", Vec("[x, y, z] euler degrees")),
                    ("look_at", P("string", "Turn to face another object by name, e.g. aim a camera or light at \"Cube\"")),
                    ("scale", Vec("[x, y, z]. A plane is 10x10 m in X and Z and lies flat: scale x and z, keep y 1 (scale [3, 1, 3] = 30x30 m). A quad is 1x1 m facing Z.")),
                    ("color", P("string", "#rrggbb")),
                    ("emission", P("string", "Glow colour #rrggbb, or \"#000000\" to turn the glow off")),
                    ("rename", P("string", "New name")),
                    ("parent", P("string", "New parent name, or \"\" for the scene root")),
                    ("active", P("boolean", "Show or hide")),
                    ("add_component", P("string", "Component type name to add, e.g. Rigidbody, BoxCollider, AudioSource")),
                    ("properties", P("object", "{\"Component.member\": value}")),
                    ("delete", P("boolean", "Delete the object"))),
                "name"),
            Tool("run_csharp",
                "Run a C# snippet in the editor (UnityEngine and UnityEditor available) for anything the other tools " +
                "cannot do. It is the body of a static method; print(x) returns text to you. Compiles in a few seconds. " +
                "This is edit mode: use renderer.sharedMaterial (or assign a new Material to it), never renderer.material, which leaks a copy.",
                Obj(("code", P("string", "C# statements"))), "code"),
            Tool("menu_item", "Run a Unity editor menu item by its full path, e.g. \"GameObject/Align With View\".",
                Obj(("path", P("string", "Menu path"))), "path"),
            Tool("guide",
                "Read a short how-to page with tested values and code before that kind of work: " + Guides.Index() +
                ". Call with no name to list them.",
                Obj(("name", P("string", "Guide name")))),
            Tool("look", "See the scene as an image to check your work. view: scene (default) or game (through the scene camera).",
                Obj(("view", P("string", "scene or game")))),
            Tool("read_console", "Read the Unity console: error and warning counts and the latest entries.",
                Obj(("level", P("string", "all, error or warning")), ("limit", P("integer", "How many entries (default 20)")))),
        };

        // --------------------------------------------------------- dispatch

        public static Result Call(string name, Dictionary<string, object> a)
        {
            switch (name)
            {
                case "get_scene":
                    return Ok(Ops.SceneInfo(Mathf.Clamp(Json.GetInt(a, "depth", 3), 0, 6)), "Read the scene");
                case "create_object": return Create(a);
                case "modify_object": return Modify(a);
                case "run_csharp":
                {
                    var r = CSharpRunner.Run(Json.GetStr(a, "code", ""), LocalAgent.AllowSystem);
                    var last = r.Output.Trim().Split('\n').LastOrDefault() ?? "";
                    return r.Ok
                        ? Ok(r.Output, "Ran C# - " + ClaudeBridge.Trim(last, 70))
                        : Fail(r.Output, (r.Refused ? "Refused C# - " : "C# failed - ") + ClaudeBridge.Trim(last, 70));
                }
                case "menu_item":
                {
                    var path = Json.GetStr(a, "path", "") ?? "";
                    // Play mode needs a domain reload, and reloads are held while the agent runs (PendingAttach.cs).
                    if (LocalAgent.ReloadLocked && path.Trim().TrimEnd('/').Equals("Edit/Play", StringComparison.OrdinalIgnoreCase))
                        return Fail("Play mode can't start while you are working (Unity would reload scripts under you). " +
                                    "Finish this message and tell the user to press Play.", "Refused Play during a run");
                    var t = Ops.Menu(path);
                    return t.StartsWith("Executed") ? Ok(t, "Menu - " + path) : Fail(t, "Menu refused - " + path);
                }
                case "look": return Look(Json.GetStr(a, "view", "scene"));
                case "guide":
                {
                    var g = Guides.Read(Json.GetStr(a, "name", ""));
                    var n = Json.GetStr(a, "name", "");
                    return g.ok ? Ok(g.text, string.IsNullOrEmpty(n) ? "Listed the guides" : "Read the " + n + " guide")
                                : Fail(g.text, "No guide " + n);
                }
                case "read_console":
                    return Ok(ClaudeBridge.ReadConsole(Json.GetStr(a, "level", "all"), Json.GetInt(a, "limit", 20), false),
                        $"Read the console ({ClaudeBridge.ErrorCount} errors)");
                default:
                    return Fail($"Unknown tool {name}. Tools: get_scene, create_object, modify_object, run_csharp, " +
                                "menu_item, look, guide, read_console.", "Unknown tool " + name);
            }
        }

        // ----------------------------------------------------------- create

        static Result Create(Dictionary<string, object> a)
        {
            var kind = (Json.GetStr(a, "kind", "") ?? "").Trim().ToLowerInvariant().Replace(" ", "_");
            GameObject go;
            switch (kind)
            {
                case "cube": go = GameObject.CreatePrimitive(PrimitiveType.Cube); break;
                case "sphere": go = GameObject.CreatePrimitive(PrimitiveType.Sphere); break;
                case "plane": case "ground": go = GameObject.CreatePrimitive(PrimitiveType.Plane); break;
                case "cylinder": go = GameObject.CreatePrimitive(PrimitiveType.Cylinder); break;
                case "capsule": go = GameObject.CreatePrimitive(PrimitiveType.Capsule); break;
                case "quad": go = GameObject.CreatePrimitive(PrimitiveType.Quad); break;
                case "empty": go = new GameObject(); break;
                case "light": case "directional_light": case "point_light": case "spot_light":
                {
                    go = new GameObject();
                    var l = go.AddComponent<Light>();
                    l.type = kind == "point_light" ? LightType.Point : kind == "spot_light" ? LightType.Spot : LightType.Directional;
                    l.shadows = LightShadows.Soft;
                    if (l.type == LightType.Directional && !a.ContainsKey("rotation"))
                        go.transform.rotation = Quaternion.Euler(50, -30, 0);
                    break;
                }
                case "camera": go = new GameObject(); go.AddComponent<Camera>(); go.tag = "MainCamera"; break;
                default:
                    return Fail($"Unknown kind '{kind}'. Use cube, sphere, plane, cylinder, capsule, quad, empty, " +
                                "directional_light, point_light, spot_light or camera.", "Unknown kind " + kind);
            }
            go.name = Json.GetStr(a, "name", null) ?? Title(kind);
            Undo.RegisterCreatedObjectUndo(go, "MCP create " + go.name);

            var parent = Json.GetStr(a, "parent", null);
            if (!string.IsNullOrEmpty(parent))
            {
                var p = Find(parent);
                if (p == null) { Object.DestroyImmediate(go); return Fail($"Parent '{parent}' not found.", "Parent not found"); }
                go.transform.SetParent(p.transform, false);
            }
            ApplyTransform(go, a);
            var notes = new List<string>();
            if (a.TryGetValue("color", out var col) && col != null) notes.Add(SetColor(go, col));
            if (a.TryGetValue("emission", out var em) && em != null) notes.Add(SetEmission(go, em));
            var faced = Face(go, a);
            if (faced != null) notes.Add(faced + ".");
            notes.AddRange(Warnings(go, kind));
            if (a.TryGetValue("intensity", out var inten) && inten is double di && go.TryGetComponent<Light>(out var li))
                li.intensity = (float)di;
            Selection.activeGameObject = go;
            Dirty();
            var t = go.transform;
            return Ok($"Created '{Path(go)}' ({kind}) at {V(t.position)}, rotation {V(t.eulerAngles)}, scale {V(t.localScale)}." +
                      (notes.Count > 0 ? " " + string.Join(" ", notes) : ""), $"Created {go.name}");
        }

        // ----------------------------------------------------------- modify

        static Result Modify(Dictionary<string, object> a)
        {
            var name = Json.GetStr(a, "name", "");
            var go = Find(name);
            if (go == null) return Fail($"No object named '{name}'. Call get_scene to see names.", $"Not found: {name}");

            if (Json.GetBool(a, "delete"))
            {
                var p = Path(go);
                Undo.DestroyObjectImmediate(go);
                Dirty();
                return Ok($"Deleted '{p}'.", "Deleted " + name);
            }

            Undo.RecordObject(go.transform, "MCP modify");
            Undo.RecordObject(go, "MCP modify");
            var done = new List<string>();
            var errs = new List<string>();

            if (a.ContainsKey("parent"))
            {
                var pn = Json.GetStr(a, "parent", "");
                if (string.IsNullOrEmpty(pn)) { Undo.SetTransformParent(go.transform, null, "MCP parent"); done.Add("moved to root"); }
                else
                {
                    var p = Find(pn);
                    if (p == null) errs.Add($"parent '{pn}' not found");
                    else { Undo.SetTransformParent(go.transform, p.transform, "MCP parent"); done.Add("parent " + p.name); }
                }
            }
            if (ApplyTransform(go, a)) done.Add("transform");
            var faced = Face(go, a);
            if (faced != null) (faced.StartsWith("facing") ? done : errs).Add(faced);
            var rn = Json.GetStr(a, "rename", null);
            if (!string.IsNullOrEmpty(rn)) { go.name = rn; done.Add("renamed"); }
            if (a.TryGetValue("active", out var act) && act is bool ab) { go.SetActive(ab); done.Add(ab ? "shown" : "hidden"); }
            if (a.TryGetValue("color", out var col) && col != null) done.Add(SetColor(go, col));
            if (a.TryGetValue("emission", out var em) && em != null) done.Add(SetEmission(go, em));

            var add = Json.GetStr(a, "add_component", null);
            if (!string.IsNullOrEmpty(add))
            {
                var type = FindComponentType(add);
                var script = type == null ? PendingAttach.UncompiledScript(add) : null;
                if (type == null && script != null)
                {
                    PendingAttach.Queue(go, add);
                    done.Add($"{add} queued: {script} is not compiled yet. Unity compiles new scripts when this run ends " +
                             "and the panel adds the component then, so do not retry it; set its fields in a later message");
                }
                else if (type == null) errs.Add($"no component type '{add}'");
                else if (go.GetComponent(type) != null) done.Add($"already has {type.Name}");
                else { Undo.AddComponent(go, type); done.Add("added " + type.Name); }
            }

            if (a.TryGetValue("properties", out var props) && props is Dictionary<string, object> pd)
                foreach (var kv in pd)
                {
                    try { done.Add(SetMember(go, kv.Key, kv.Value)); }
                    catch (Exception e) { errs.Add($"{kv.Key}: {e.Message}"); }
                }

            Dirty();
            var t = go.transform;
            var warn = a.ContainsKey("parent") || a.ContainsKey("scale") ? Warnings(go, null) : new List<string>();
            var text = $"'{Path(go)}': {(done.Count > 0 ? string.Join(", ", done) : "nothing changed")}. " +
                       $"Now at {V(t.position)}, rotation {V(t.eulerAngles)}, scale {V(t.localScale)}." +
                       (warn.Count > 0 ? " " + string.Join(" ", warn) : "") +
                       (errs.Count > 0 ? " PROBLEMS: " + string.Join("; ", errs) : "");
            return errs.Count > 0 ? Fail(text, $"Modified {go.name} with problems") : Ok(text, $"Modified {go.name}");
        }

        // ------------------------------------------------------------- look

        static int _lookN;

        static Result Look(string view)
        {
            // With no graphics device (-nographics) Camera.Render is a native crash that takes the editor down,
            // not an exception, so refuse before touching a camera.
            if (SystemInfo.graphicsDeviceType == UnityEngine.Rendering.GraphicsDeviceType.Null)
                return new Result
                {
                    Ok = false,
                    Text = "look is unavailable: this editor runs without a graphics device (-nographics), so nothing can be rendered. Use get_scene to check the result instead.",
                    Summary = "Can't look: no graphics device",
                };
            const int W = 768, H = 432;
            Camera cam;
            GameObject temp = null;
            string which;
            var sv = Application.isBatchMode ? null : SceneView.lastActiveSceneView;
            if (view == "game")
            {
                cam = Camera.main ? Camera.main : Object.FindAnyObjectByType<Camera>();
                if (cam == null) return Fail("No camera in the scene. Use view \"scene\", or create a camera.", "No camera to look through");
                which = "game view through " + cam.name;
            }
            else if (sv != null && sv.camera != null)
            {
                cam = sv.camera;
                which = "scene view";
            }
            else
            {
                // No Scene view (batch mode, or none open): frame everything with a temporary camera.
                temp = new GameObject("__mcp_look_cam") { hideFlags = HideFlags.HideAndDontSave };
                cam = temp.AddComponent<Camera>();
                cam.fieldOfView = 50;
                cam.clearFlags = CameraClearFlags.Skybox;
                var b = SceneBounds();
                var radius = Mathf.Max(1f, b.extents.magnitude);
                var dir = new Vector3(-0.8f, 0.7f, -1f).normalized;
                var dist = radius / Mathf.Sin(cam.fieldOfView * 0.5f * Mathf.Deg2Rad) * 0.95f;
                cam.transform.position = b.center + dir * dist;
                cam.transform.LookAt(b.center);
                cam.nearClipPlane = 0.05f;
                cam.farClipPlane = dist + radius * 4 + 100;
                which = "overview camera framing the whole scene";
            }

            var rt = RenderTexture.GetTemporary(W, H, 24, RenderTextureFormat.ARGB32);
            var tex = new Texture2D(W, H, TextureFormat.RGB24, false);
            var prevTarget = cam.targetTexture;
            var prevActive = RenderTexture.active;
            try
            {
                cam.targetTexture = rt;
                cam.Render();
                RenderTexture.active = rt;
                tex.ReadPixels(new Rect(0, 0, W, H), 0, 0);
                tex.Apply();
            }
            finally
            {
                cam.targetTexture = prevTarget;
                RenderTexture.active = prevActive;
                RenderTexture.ReleaseTemporary(rt);
                if (temp != null) Object.DestroyImmediate(temp);
            }
            var px = tex.GetPixels32();
            double sum = 0;
            for (int i = 0; i < px.Length; i += 7) sum += (px[i].r + px[i].g + px[i].b) / 3.0;
            var mean = sum / Math.Ceiling(px.Length / 7.0);
            var jpg = tex.EncodeToJPG(82);
            Object.DestroyImmediate(tex);

            var dir2 = System.IO.Path.Combine(Directory.GetParent(Application.dataPath).FullName, "Temp", "ClaudePanel");
            Directory.CreateDirectory(dir2);
            var path = System.IO.Path.Combine(dir2, $"look_{++_lookN:00}.jpg");
            File.WriteAllBytes(path, jpg);

            return new Result
            {
                Ok = true,
                Text = $"Image of the {which} ({W}x{H}) attached in the next message.",
                Summary = which.StartsWith("overview") ? "Looked at the whole scene" : $"Looked at the {(view == "game" ? "game" : "scene")} view",
                ImageDataUri = "data:image/jpeg;base64," + Convert.ToBase64String(jpg),
                ImagePath = path + $" (mean brightness {mean:0.0}/255, {SystemInfo.graphicsDeviceType})",
            };
        }

        /// <summary>What the overview frames: every renderer except a huge flat ground or sea (LESSONS 11: a 500 m
        /// sea plane shrank a 16 m island to a dot). Returns all renderers when nothing else is there.</summary>
        public static Bounds SceneBounds()
        {
            var rs = Object.FindObjectsByType<Renderer>(FindObjectsInactive.Exclude)
                .Where(r => !(r is ParticleSystemRenderer) && r.gameObject.hideFlags == HideFlags.None).ToArray();
            if (rs.Length == 0) return new Bounds(Vector3.zero, Vector3.one * 4);
            bool Flat(Bounds x) => x.size.y < 0.05f * Mathf.Max(x.size.x, x.size.z);
            var rest = rs.Where(r => !Flat(r.bounds)).ToArray();
            if (rest.Length == 0) rest = rs;
            var b = rest[0].bounds;
            foreach (var r in rest) b.Encapsulate(r.bounds);
            // Keep flat pieces that are about the content's size (a jetty deck, a floor), drop the ones far larger.
            var span = Mathf.Max(b.size.x, b.size.z, 2f);
            foreach (var r in rs)
                if (Flat(r.bounds) && Mathf.Max(r.bounds.size.x, r.bounds.size.z) <= span * 1.5f) b.Encapsulate(r.bounds);
            return b;
        }

        // ---------------------------------------------------------- helpers

        static void Dirty()
        {
            if (!EditorApplication.isPlaying) EditorSceneManager.MarkSceneDirty(SceneManager.GetActiveScene());
        }

        static bool ApplyTransform(GameObject go, Dictionary<string, object> a)
        {
            bool any = false;
            if (TryVec(a, "position", out var p)) { go.transform.localPosition = p; any = true; }
            if (TryVec(a, "rotation", out var r)) { go.transform.localEulerAngles = r; any = true; }
            if (TryVec(a, "scale", out var s)) { go.transform.localScale = s; any = true; }
            return any;
        }

        /// <summary>look_at: turn to face a named object. Null when not asked.</summary>
        static string Face(GameObject go, Dictionary<string, object> a)
        {
            var lookAt = Json.GetStr(a, "look_at", null);
            if (string.IsNullOrEmpty(lookAt)) return null;
            var target = Find(lookAt);
            if (target == null) return $"look_at target '{lookAt}' not found";
            var tr = target.GetComponent<Renderer>();
            go.transform.LookAt(tr != null ? tr.bounds.center : target.transform.position);
            return "facing " + target.name;
        }

        static bool TryVec(Dictionary<string, object> a, string k, out Vector3 v)
        {
            v = default;
            if (!a.TryGetValue(k, out var o) || !(o is List<object> l) || l.Count == 0) return false;
            float F(int i) => i < l.Count && l[i] is double d ? (float)d : (k == "scale" && l.Count == 1 && l[0] is double d0 ? (float)d0 : 0f);
            v = new Vector3(F(0), F(1), F(2));
            return true;
        }

        static string SetColor(GameObject go, object value)
        {
            if (!TryColor(value, out var c)) return $"(colour '{value}' not understood, use #rrggbb)";
            if (go.TryGetComponent<Light>(out var light))
            {
                Undo.RecordObject(light, "MCP colour");
                light.color = c;
                return "light colour " + ColorUtility.ToHtmlStringRGB(c);
            }
            var r = go.GetComponent<Renderer>();
            if (r == null) return "(no renderer or light to colour)";
            var src = r.sharedMaterial;
            var mat = src != null ? new Material(src) : new Material(Shader.Find("Standard"));
            mat.name = go.name + " colour";
            mat.color = c;
            Undo.RecordObject(r, "MCP colour");
            r.sharedMaterial = mat;
            return "colour #" + ColorUtility.ToHtmlStringRGB(c);
        }

        /// <summary>Glow: _EmissionColor + the _EMISSION keyword, the same names in Built-in Standard and URP Lit.</summary>
        static string SetEmission(GameObject go, object value)
        {
            if (!TryColor(value, out var c)) return $"(emission '{value}' not understood, use #rrggbb)";
            var r = go.GetComponent<Renderer>();
            if (r == null) return "(no renderer to make glow)";
            var src = r.sharedMaterial;
            var mat = src != null && src.name.EndsWith(" colour") ? src
                : src != null ? new Material(src) { name = go.name + " colour" } : new Material(Shader.Find("Standard")) { name = go.name + " colour" };
            Undo.RecordObject(mat, "MCP emission");
            var on = c.maxColorComponent > 0.001f;
            mat.SetColor("_EmissionColor", on ? c : Color.black);   // x1: brighter clips to white without HDR tonemapping
            if (on) mat.EnableKeyword("_EMISSION"); else mat.DisableKeyword("_EMISSION");
            mat.globalIlluminationFlags = on ? MaterialGlobalIlluminationFlags.RealtimeEmissive : MaterialGlobalIlluminationFlags.EmissiveIsBlack;
            if (r.sharedMaterial != mat) { Undo.RecordObject(r, "MCP emission"); r.sharedMaterial = mat; }
            return on ? "glow #" + ColorUtility.ToHtmlStringRGB(c) : "glow off";
        }

        /// <summary>Cheap checks for mistakes seen in live runs (12-19 lighthouse on 6000.7.1f1).</summary>
        static List<string> Warnings(GameObject go, string kind)
        {
            var w = new List<string>();
            var p = go.transform.parent;
            if (p != null)
            {
                var s = p.lossyScale;
                float mx = Mathf.Max(Mathf.Abs(s.x), Mathf.Abs(s.y), Mathf.Abs(s.z)), mn = Mathf.Min(Mathf.Abs(s.x), Mathf.Abs(s.y), Mathf.Abs(s.z));
                if (mn > 0 && mx / mn > 1.5f)
                    w.Add($"WARNING: parent '{p.name}' is stretched (scale {V(s)}), so this child is squashed and skewed with it. " +
                          "Make an empty as the group's parent and put both under it.");
                if (go.TryGetComponent<Light>(out _) || go.TryGetComponent<Camera>(out _))
                    w.Add("Note: position is local to the parent (world position is shown above).");
            }
            if (kind == "quad")
                w.Add("Note: a quad is one-sided (invisible from behind). For leaves, sails or signs seen from both sides use a flattened cube or sphere.");
            return w;
        }

        static bool TryColor(object v, out Color c)
        {
            c = Color.white;
            if (v is string s)
            {
                s = s.Trim();
                if (ColorUtility.TryParseHtmlString(s, out c)) return true;
                return ColorUtility.TryParseHtmlString("#" + s, out c);
            }
            if (v is List<object> l && l.Count >= 3 && l.All(x => x is double))
            {
                var f = l.Select(x => (float)(double)x).ToArray();
                if (f.Take(3).Any(x => x > 1f)) for (int i = 0; i < f.Length; i++) f[i] /= 255f;
                c = new Color(f[0], f[1], f[2], f.Length > 3 ? f[3] : 1f);
                return true;
            }
            return false;
        }

        /// <summary>Find by path ("A/B/C") or, failing that, the first object with that name (inactive included).</summary>
        public static GameObject Find(string nameOrPath)
        {
            if (string.IsNullOrEmpty(nameOrPath)) return null;
            nameOrPath = nameOrPath.Trim().TrimStart('/');
            var roots = SceneManager.GetActiveScene().GetRootGameObjects();
            var parts = nameOrPath.Split('/');
            if (parts.Length > 1)
            {
                var cur = roots.FirstOrDefault(r => r.name == parts[0])?.transform;
                for (int i = 1; cur != null && i < parts.Length; i++) cur = cur.Find(parts[i]);
                if (cur != null) return cur.gameObject;
            }
            foreach (var r in roots)
            {
                var hit = r.GetComponentsInChildren<Transform>(true).FirstOrDefault(t => t.name == nameOrPath);
                if (hit != null) return hit.gameObject;
            }
            foreach (var r in roots)
            {
                var hit = r.GetComponentsInChildren<Transform>(true)
                    .FirstOrDefault(t => string.Equals(t.name, nameOrPath, StringComparison.OrdinalIgnoreCase));
                if (hit != null) return hit.gameObject;
            }
            return null;
        }

        static Type FindComponentType(string name)
        {
            foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
            {
                Type[] types;
                try { types = asm.GetTypes(); } catch { continue; }
                foreach (var t in types)
                    if (typeof(Component).IsAssignableFrom(t) && !t.IsAbstract &&
                        (t.Name == name || t.FullName == name))
                        return t;
            }
            return null;
        }

        static string SetMember(GameObject go, string key, object value)
        {
            var dot = key.LastIndexOf('.');
            if (dot <= 0) throw new Exception("use \"Component.member\"");
            var compName = key.Substring(0, dot);
            var member = key.Substring(dot + 1);
            var comp = compName == "GameObject" ? (Object)go
                : compName == "Transform" ? go.transform
                : (Object)go.GetComponent(compName);
            if (comp == null) throw new Exception($"no {compName} on {go.name}");
            const BindingFlags bf = BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase;
            var t = comp.GetType();
            var prop = t.GetProperty(member, bf);
            var field = prop == null ? t.GetField(member, bf) : null;
            var target = prop?.PropertyType ?? field?.FieldType ?? throw new Exception($"{t.Name} has no member '{member}'");
            var conv = ConvertValue(value, target);
            Undo.RecordObject(comp, "MCP set " + key);
            if (prop != null)
            {
                if (!prop.CanWrite) throw new Exception($"{t.Name}.{prop.Name} is read-only");
                prop.SetValue(comp, conv);
            }
            else field.SetValue(comp, conv);
            EditorUtility.SetDirty(comp);
            return $"{t.Name}.{prop?.Name ?? field.Name} = {Fmt(conv)}";
        }

        static object ConvertValue(object v, Type t)
        {
            if (t == typeof(float) && v is double d1) return (float)d1;
            if (t == typeof(double) && v is double d2) return d2;
            if (t == typeof(int) && v is double d3) return (int)Math.Round(d3);
            if (t == typeof(bool) && v is bool b) return b;
            if (t == typeof(string)) return v?.ToString();
            if (t.IsEnum && v is string es) return Enum.Parse(t, es.Replace(" ", ""), true);
            if (t.IsEnum && v is double ed) return Enum.ToObject(t, (int)ed);
            if (t == typeof(Color) && TryColor(v, out var c)) return c;
            if (v is List<object> l && l.All(x => x is double))
            {
                var f = l.Select(x => (float)(double)x).ToArray();
                float F(int i) => i < f.Length ? f[i] : 0f;
                if (t == typeof(Vector3)) return new Vector3(F(0), F(1), F(2));
                if (t == typeof(Vector2)) return new Vector2(F(0), F(1));
                if (t == typeof(Vector4)) return new Vector4(F(0), F(1), F(2), F(3));
                if (t == typeof(Quaternion)) return Quaternion.Euler(F(0), F(1), F(2));
            }
            if (typeof(Object).IsAssignableFrom(t) && v is string path)
            {
                var asset = AssetDatabase.LoadAssetAtPath(path, t);
                if (asset != null) return asset;
                var go = Find(path);
                if (go != null) return t == typeof(GameObject) ? (object)go : go.GetComponent(t);
            }
            throw new Exception($"cannot turn {Json.Write(v)} into {t.Name}");
        }

        static string Fmt(object o) => o is Vector3 v ? V(v) : o is Color c ? "#" + ColorUtility.ToHtmlStringRGBA(c) : o?.ToString();

        static string V(Vector3 v) => string.Format(CultureInfo.InvariantCulture, "({0:0.##}, {1:0.##}, {2:0.##})", v.x, v.y, v.z);

        static string Path(GameObject go)
        {
            var t = go.transform;
            var s = t.name;
            while (t.parent != null) { t = t.parent; s = t.name + "/" + s; }
            return s;
        }

        static string Title(string kind) =>
            string.Join("", kind.Split('_').Select(w => w.Length == 0 ? w : char.ToUpperInvariant(w[0]) + w.Substring(1)));
    }
}
