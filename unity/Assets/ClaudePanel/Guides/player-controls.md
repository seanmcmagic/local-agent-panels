# player-controls: a walking player with camera-relative movement and a follow camera

## Which input system is on?
Unity 6.7 still has the old Input Manager (deprecated) and the Input System package. ProjectSettings
activeInputHandler: 0 = old only, 1 = Input System only, 2 = both (idea from gamedev-skills
unity-input-system, Apache-2.0). The scripts below pick the backend with #if; both branches compile on 6000.7.1f1 (Input System 6.7.0).
Check the result with the play tool (action controls): it plays the game with fake input, which works
only for the Input System branch.

```csharp
var txt = System.IO.File.ReadAllText("ProjectSettings/ProjectSettings.asset");
var m = System.Text.RegularExpressions.Regex.Match(txt, @"activeInputHandler: (\d)");
var inputSystem = System.Type.GetType("UnityEngine.InputSystem.InputSystem, Unity.InputSystem") != null;
print("activeInputHandler = " + (m.Success ? m.Groups[1].Value : "?") + " (0 old, 1 new, 2 both); Input System package installed: " + inputSystem);
```

## Writing a script, then attaching it
Write the file with run_csharp (System.IO.File.WriteAllText to Assets/Scripts/Name.cs, file name =
class name), AssetDatabase.Refresh(), then modify_object add_component "Name". It compiles when this run
ends; the panel queues the component and adds it then. Don't retry. One compile error blocks every script.

## Camera-relative movement (the part most builds get wrong)
"Forward" = away from the camera, not world +Z, or controls flip when the camera swings round.
Flatten the camera's forward and right onto the ground: move = fwd * input.y + right * input.x.

```csharp-script
using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

// WASD / left stick moves relative to the camera; Space / south button jumps.
[RequireComponent(typeof(CharacterController))]
public class PlayerMove : MonoBehaviour
{
    public float speed = 5f, turnSpeed = 720f, jumpHeight = 1.2f, gravity = -20f;
    public Transform cam;                 // leave empty to use Camera.main
    CharacterController cc;
    float vy;

    void Awake() { cc = GetComponent<CharacterController>(); if (cam == null && Camera.main) cam = Camera.main.transform; }

    static Vector2 ReadMove(out bool jump)
    {
#if ENABLE_INPUT_SYSTEM
        Vector2 v = Vector2.zero; jump = false;
        var k = Keyboard.current;
        if (k != null)
        {
            v.x = (k.dKey.isPressed ? 1 : 0) - (k.aKey.isPressed ? 1 : 0);
            v.y = (k.wKey.isPressed ? 1 : 0) - (k.sKey.isPressed ? 1 : 0);
            jump |= k.spaceKey.wasPressedThisFrame;
        }
        var g = Gamepad.current;
        if (g != null) { var s = g.leftStick.ReadValue(); if (s.sqrMagnitude > v.sqrMagnitude) v = s; jump |= g.buttonSouth.wasPressedThisFrame; }
        return v;
#else
        jump = Input.GetButtonDown("Jump");
        return new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical"));
#endif
    }

    void Update()
    {
        var input = Vector2.ClampMagnitude(ReadMove(out bool jump), 1f);
        Vector3 fwd = cam ? cam.forward : Vector3.forward, right = cam ? cam.right : Vector3.right;
        fwd.y = 0f; right.y = 0f; fwd.Normalize(); right.Normalize();
        Vector3 move = fwd * input.y + right * input.x;
        if (move.sqrMagnitude > 0.001f)
            transform.rotation = Quaternion.RotateTowards(transform.rotation, Quaternion.LookRotation(move), turnSpeed * Time.deltaTime);
        if (cc.isGrounded) { vy = -1f; if (jump) vy = Mathf.Sqrt(jumpHeight * -2f * gravity); }
        vy += gravity * Time.deltaTime;
        cc.Move((move * speed + Vector3.up * vy) * Time.deltaTime);
    }
}
```

```csharp-script
using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

// Orbit-follow camera for the Main Camera. Follows the object tagged or named "Player". Mouse / right stick orbits.
public class FollowCamera : MonoBehaviour
{
    public Transform target;
    public float distance = 6f, height = 1.6f, sensitivity = 3f, smooth = 0.08f;
    public float pitch = 15f, minPitch = -10f, maxPitch = 60f;
    float yaw; Vector3 vel;

    void Start()
    {
        if (!target) { var p = GameObject.FindWithTag("Player") ?? GameObject.Find("Player"); if (p) target = p.transform; }
        if (target) yaw = target.eulerAngles.y;
    }

    void LateUpdate()
    {
        if (!target) return;
        Vector2 look;
#if ENABLE_INPUT_SYSTEM
        look = Mouse.current != null ? Mouse.current.delta.ReadValue() * 0.1f : Vector2.zero;
        if (Gamepad.current != null) look += Gamepad.current.rightStick.ReadValue() * 2f;
#else
        look = new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y"));
#endif
        yaw += look.x * sensitivity;
        pitch = Mathf.Clamp(pitch - look.y * sensitivity, minPitch, maxPitch);
        var pivot = target.position + Vector3.up * height;
        var want = pivot + Quaternion.Euler(pitch, yaw, 0f) * new Vector3(0f, 0f, -distance);
        // Pull in when a wall is in the way.
        if (Physics.SphereCast(pivot, 0.25f, want - pivot, out var hit, distance)) want = pivot + (want - pivot).normalized * (hit.distance - 0.1f);
        transform.position = Vector3.SmoothDamp(transform.position, want, ref vel, smooth);
        transform.LookAt(pivot);
    }
}
```

## Put it together
1. Player: create_object kind "capsule" "Player" at y 1; modify_object add_component "CharacterController".
2. Write PlayerMove.cs and FollowCamera.cs as above, AssetDatabase.Refresh(), then add_component
   "PlayerMove" on Player and "FollowCamera" on the main camera (both queued until the run ends).
3. FollowCamera finds the object tagged or named "Player" by itself; tag the capsule "Player"
   (modify_object properties {"GameObject.tag": "Player"} or run_csharp go.tag = "Player").
4. The ground needs a collider (a Plane has one). The user presses Play to try it.
