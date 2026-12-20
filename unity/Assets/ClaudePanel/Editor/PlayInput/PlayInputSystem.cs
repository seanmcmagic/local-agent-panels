// PlayInputSystem.cs — fake keyboard, mouse and gamepad for the play tool (LocalAgent.Play.cs).
//
// Compiled only when the project has the Input System package (this folder's asmdef is gated on
// com.unity.inputsystem), so the panel still builds without it. Games that read the old Input Manager
// (Input.GetAxis / GetKey) cannot be driven this way; the play tool says so.
using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

namespace ClaudePanel
{
    [InitializeOnLoad]
    static class PlayInputSystem
    {
        static PlayInputSystem() { LocalTools.PlayInput = new Driver(); }

        sealed class Driver : LocalTools.IPlayInput
        {
            Keyboard _kb; Gamepad _pad; Mouse _mouse;
            InputSettings.BackgroundBehavior _bg;
            InputSettings.EditorInputBehaviorInPlayMode _editor;
            bool _begun;

            public void Begin()
            {
                if (_begun) End();
                // Unfocused (or headless) Unity drops keyboard input unless told otherwise (MEASURED 12-20: W moved 0 m).
                _bg = InputSystem.settings.backgroundBehavior;
                _editor = InputSystem.settings.editorInputBehaviorInPlayMode;
                InputSystem.settings.backgroundBehavior = InputSettings.BackgroundBehavior.IgnoreFocus;
                InputSystem.settings.editorInputBehaviorInPlayMode = InputSettings.EditorInputBehaviorInPlayMode.AllDeviceInputAlwaysGoesToGameView;
                _kb = InputSystem.AddDevice<Keyboard>("PanelKeyboard");
                _pad = InputSystem.AddDevice<Gamepad>("PanelGamepad");
                _mouse = InputSystem.AddDevice<Mouse>("PanelMouse");
                _kb.MakeCurrent(); _pad.MakeCurrent(); _mouse.MakeCurrent();
                _begun = true;
            }

            static Key Map(string k)
            {
                switch ((k ?? "").Trim().ToLowerInvariant())
                {
                    case " ": case "space": case "jump": return Key.Space;
                    case "shift": case "lshift": return Key.LeftShift;
                    case "ctrl": case "control": return Key.LeftCtrl;
                    case "enter": case "return": return Key.Enter;
                    case "esc": case "escape": return Key.Escape;
                    case "tab": return Key.Tab;
                    case "up": return Key.UpArrow;
                    case "down": return Key.DownArrow;
                    case "left": return Key.LeftArrow;
                    case "right": return Key.RightArrow;
                }
                var s = k.Trim();
                if (s.Length == 1 && char.IsDigit(s[0])) s = "Digit" + s;
                return Enum.TryParse(s, true, out Key key) ? key : Key.None;
            }

            public string Keys(IEnumerable<string> names)
            {
                var list = names.Select(n => (n, Map(n))).ToList();
                var bad = list.Where(x => x.Item2 == Key.None).Select(x => x.n).ToList();
                InputSystem.QueueStateEvent(_kb, new KeyboardState(list.Where(x => x.Item2 != Key.None).Select(x => x.Item2).ToArray()));
                return bad.Count == 0 ? null : "unknown key " + string.Join(", ", bad);
            }

            // Browser "standard" gamepad numbering (0 = A, as the three.js panel uses); Unity's enum starts at the D-pad.
            static readonly GamepadButton[] Standard =
            {
                GamepadButton.South, GamepadButton.East, GamepadButton.West, GamepadButton.North,
                GamepadButton.LeftShoulder, GamepadButton.RightShoulder, GamepadButton.LeftTrigger, GamepadButton.RightTrigger,
                GamepadButton.Select, GamepadButton.Start, GamepadButton.LeftStick, GamepadButton.RightStick,
                GamepadButton.DpadUp, GamepadButton.DpadDown, GamepadButton.DpadLeft, GamepadButton.DpadRight,
            };

            public void Pad(Vector2 left, Vector2 right, IEnumerable<int> buttons)
            {
                var s = new GamepadState { leftStick = left, rightStick = right };
                foreach (var b in buttons) if (b >= 0 && b < Standard.Length) s = s.WithButton(Standard[b]);
                InputSystem.QueueStateEvent(_pad, s);
            }

            public void MouseDelta(Vector2 d, bool rightButton)
            {
                var s = new MouseState { delta = d, position = new Vector2(Screen.width / 2f, Screen.height / 2f) };
                if (rightButton) s = s.WithButton(MouseButton.Right);
                InputSystem.QueueStateEvent(_mouse, s);
            }

            public void ReleaseAll()
            {
                if (!_begun) return;
                InputSystem.QueueStateEvent(_kb, new KeyboardState());
                InputSystem.QueueStateEvent(_pad, new GamepadState());
                InputSystem.QueueStateEvent(_mouse, new MouseState());
            }

            public void End()
            {
                if (!_begun) return;
                _begun = false;
                foreach (var d in new InputDevice[] { _kb, _pad, _mouse })
                    if (d != null && d.added) InputSystem.RemoveDevice(d);
                InputSystem.settings.backgroundBehavior = _bg;
                InputSystem.settings.editorInputBehaviorInPlayMode = _editor;
            }
        }
    }
}
