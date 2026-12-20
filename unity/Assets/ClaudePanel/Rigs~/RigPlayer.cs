// Written by the Unity Local MCP Panel's game_mode tool: camera-relative movement on Unity's CharacterController.
// Tune the numbers (speed, jumpHeight, gravity); keep the direction math as it is (the panel's controls check tests it).
using UnityEngine;

[RequireComponent(typeof(CharacterController))]
public class RigPlayer : MonoBehaviour
{
    public float speed = 5f;
    public float jumpHeight = 1.2f;
    public float gravity = -20f;
    public float turnDegreesPerSecond = 720f;
    public bool canJump = true;

    CharacterController _cc;
    float _vy;

    void Awake()
    {
        _cc = GetComponent<CharacterController>();
        _cc.minMoveDistance = 0f;   // at high frame rates each fall step is under the 1 mm default, so isGrounded never comes true
    }

    void Update()
    {
        var cam = Camera.main;
        var input = RigInput.Move();
        Vector3 move;
        if (RigConfig.Mode == "side-scroller")
            move = Vector3.right * input.x;            // the side camera faces +Z, so screen right is world +X
        else
        {
            var f = cam != null ? cam.transform.forward : Vector3.forward; f.y = 0;
            var r = cam != null ? cam.transform.right : Vector3.right; r.y = 0;
            if (f.sqrMagnitude < 1e-4f) f = cam != null ? cam.transform.up : Vector3.forward;   // camera looking straight down
            f.y = 0; f.Normalize(); r.Normalize();
            move = f * input.y + r * input.x;          // forward = away from the camera, right = screen right
        }
        if (_cc.isGrounded && _vy < 0) _vy = -2f;
        if (canJump && _cc.isGrounded && RigInput.Jump()) _vy = Mathf.Sqrt(jumpHeight * -2f * gravity);
        _vy += gravity * Time.deltaTime;
        _cc.Move((move * speed + Vector3.up * _vy) * Time.deltaTime);

        if (RigConfig.Mode == "first-person")
        {
            if (cam != null) transform.rotation = Quaternion.Euler(0, cam.transform.eulerAngles.y, 0);
        }
        else if (move.sqrMagnitude > 0.01f)
            transform.rotation = Quaternion.RotateTowards(transform.rotation, Quaternion.LookRotation(move), turnDegreesPerSecond * Time.deltaTime);
    }
}
