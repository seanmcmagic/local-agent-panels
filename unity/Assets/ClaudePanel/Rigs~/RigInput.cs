// Written by the Unity Local MCP Panel's game_mode tool. Every control reads through here, so the signs live in one
// place: Move().x > 0 is right, Move().y > 0 is forward (up the screen); Look().x > 0 turns right, Look().y > 0 looks up.
using UnityEngine;
using UnityEngine.InputSystem;

public static class RigInput
{
    public static float MouseDegreesPerPixel = 0.15f;
    public static float StickDegreesPerSecond = 150f;

    public static Vector2 Move()
    {
        var v = Vector2.zero;
        var k = Keyboard.current;
        if (k != null)
        {
            if (k.wKey.isPressed || k.upArrowKey.isPressed) v.y += 1;
            if (k.sKey.isPressed || k.downArrowKey.isPressed) v.y -= 1;
            if (k.dKey.isPressed || k.rightArrowKey.isPressed) v.x += 1;
            if (k.aKey.isPressed || k.leftArrowKey.isPressed) v.x -= 1;
        }
        var g = Gamepad.current;
        if (g != null) v += g.leftStick.ReadValue();
        return Vector2.ClampMagnitude(v, 1f);
    }

    /// <summary>Degrees to turn this frame.</summary>
    public static Vector2 Look()
    {
        var v = Vector2.zero;
        var m = Mouse.current;
        if (m != null) v += m.delta.ReadValue() * MouseDegreesPerPixel;
        var g = Gamepad.current;
        if (g != null) v += g.rightStick.ReadValue() * StickDegreesPerSecond * Time.deltaTime;
        return v;
    }

    public static bool Jump() =>
        (Keyboard.current != null && Keyboard.current.spaceKey.wasPressedThisFrame) ||
        (Gamepad.current != null && Gamepad.current.buttonSouth.wasPressedThisFrame);
}
