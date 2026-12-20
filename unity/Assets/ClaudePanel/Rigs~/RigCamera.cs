// Written by the Unity Local MCP Panel's game_mode tool: the camera for RigConfig.Mode. With Cinemachine 3 installed,
// third-person, top-down and side-scroller use a CinemachineCamera (smooth follow) made at Start; first-person and
// projects without Cinemachine move this camera directly. Tune the numbers; keep the signs.
using UnityEngine;
#if PANEL_CINEMACHINE
using Unity.Cinemachine;
#endif

public class RigCamera : MonoBehaviour
{
    public Transform target;
    public float distance = 6f;          // third-person: metres behind the player
    public float height = 1.6f;          // eye / focus height above the player's feet
    public float topDownHeight = 14f;
    public float topDownAngle = 65f;     // degrees down from the horizon
    public float sideDistance = 14f;
    public float pitchMin = -20f, pitchMax = 60f;
    public bool invertY = false;

    float _yaw, _pitch = 15f;
#if PANEL_CINEMACHINE
    CinemachineOrbitalFollow _orbit;
#endif

    void Start()
    {
        if (target == null) { var p = GameObject.Find("player") ?? GameObject.Find("Player"); if (p != null) target = p.transform; }
        _yaw = transform.eulerAngles.y;
        if (RigConfig.Mode == "first-person") _pitch = 0f;
#if PANEL_CINEMACHINE
        if (target != null && RigConfig.Mode != "first-person") MakeCinemachine();
#endif
    }

#if PANEL_CINEMACHINE
    bool _cm;
    void MakeCinemachine()
    {
        if (GetComponent<CinemachineBrain>() == null) gameObject.AddComponent<CinemachineBrain>();
        var go = new GameObject("RigCinemachineCamera");
        var vcam = go.AddComponent<CinemachineCamera>();
        vcam.Target.TrackingTarget = target;
        vcam.Lens.FieldOfView = GetComponent<Camera>().fieldOfView;
        if (RigConfig.Mode == "third-person")
        {
            _orbit = go.AddComponent<CinemachineOrbitalFollow>();
            _orbit.OrbitStyle = CinemachineOrbitalFollow.OrbitStyles.Sphere;
            _orbit.Radius = distance;
            _orbit.TargetOffset = new Vector3(0, height, 0);
            _orbit.HorizontalAxis.Value = _yaw;
            _orbit.VerticalAxis.Value = _pitch;
            var aim = go.AddComponent<CinemachineRotationComposer>();
            aim.TargetOffset = new Vector3(0, height, 0);
        }
        else
        {
            var follow = go.AddComponent<CinemachineFollow>();
            follow.TrackerSettings.BindingMode = Unity.Cinemachine.TargetTracking.BindingMode.WorldSpace;
            if (RigConfig.Mode == "top-down")
            {
                var rot = Quaternion.Euler(topDownAngle, 0, 0);
                go.transform.rotation = rot;
                follow.FollowOffset = -(rot * Vector3.forward) * (topDownHeight / Mathf.Sin(topDownAngle * Mathf.Deg2Rad));
            }
            else
            {
                go.transform.rotation = Quaternion.identity;
                follow.FollowOffset = new Vector3(0, 2f, -sideDistance);
            }
        }
        _cm = true;
    }
#endif

    void LateUpdate()
    {
        if (target == null) return;
        var look = RigInput.Look();
        if (invertY) look.y = -look.y;
#if PANEL_CINEMACHINE
        if (_cm)
        {
            if (_orbit != null)
            {
                _orbit.HorizontalAxis.Value += look.x;   // turn right
                _orbit.VerticalAxis.Value = Mathf.Clamp(_orbit.VerticalAxis.Value - look.y, pitchMin, pitchMax);   // mouse up: camera dips, view tilts up
            }
            return;
        }
#endif
        switch (RigConfig.Mode)
        {
            case "first-person":
                _yaw += look.x;
                _pitch = Mathf.Clamp(_pitch - look.y, -80f, 80f);   // Euler X > 0 looks down, so looking up lowers it
                transform.SetPositionAndRotation(target.position + Vector3.up * height, Quaternion.Euler(_pitch, _yaw, 0));
                break;
            case "third-person":
            {
                _yaw += look.x;
                _pitch = Mathf.Clamp(_pitch - look.y, pitchMin, pitchMax);
                var rot = Quaternion.Euler(_pitch, _yaw, 0);
                var focus = target.position + Vector3.up * height;
                transform.position = focus - rot * Vector3.forward * distance;
                transform.LookAt(focus);
                break;
            }
            case "top-down":
            {
                var rot = Quaternion.Euler(topDownAngle, 0, 0);
                transform.SetPositionAndRotation(target.position - rot * Vector3.forward * (topDownHeight / Mathf.Sin(topDownAngle * Mathf.Deg2Rad)), rot);
                break;
            }
            default:   // side-scroller
                transform.SetPositionAndRotation(target.position + new Vector3(0, 2f, -sideDistance), Quaternion.identity);
                break;
        }
    }
}
