// LocalAgent.FirstRun.cs — the agent's side of the first-run setup (FirstRun.cs): detection when the saved server
// doesn't answer, and the "Try it without a model" demo, which points the loop at the scripted demo model for one
// chat without ever saving it as the server. Same rules as the three.js and Blender panels:
//   * detection runs on the first check of a session, from Check again, or while the setup screen shows, so a saved
//     server that is down for a restart is never swapped for another one behind the user's back;
//   * New chat after the demo goes back to the saved server (or the setup screen).
using System.Threading;

namespace ClaudePanel
{
    public static partial class LocalAgent
    {
        /// <summary>The demo model's /v1 base while "Try it without a model" is on, else null.</summary>
        static volatile string DemoBase;
        static FirstRun.DemoServer _demoSrv;
        static volatile bool _demoRun;

        public static bool InDemo => DemoBase != null;

        static bool _firstRunLoaded;
        static void EnsureFirstRun() { if (!_firstRunLoaded) { _firstRunLoaded = true; FirstRun.Load(); } }

        /// <summary>Check-thread side: the server did not answer. Look for another one if the rules allow it.</summary>
        static void MaybeDetect(string saved)
        {
            if (InDemo || !FirstRun.Loaded) return;
            if (FirstRun.DetectedOnce && !FirstRun.Setup && !FirstRun.Retry) return;
            if (FirstRun.Detecting) return;
            FirstRun.DetectedOnce = true;
            FirstRun.Detecting = true;
            var wasRetry = FirstRun.Retry;
            try
            {
                var (p, _) = FirstRun.Detect(saved);
                FirstRun.RetryFailed = p == null && wasRetry;
                if (p != null && p.Base.TrimEnd('/') != (saved ?? "").TrimEnd('/'))
                {
                    var b = p.Base;
                    _queue.Enqueue(new Job { Fn = () =>   // EditorPrefs: main thread only
                    {
                        Server = b;
                        FirstRun.Setup = false;
                        Online = null;
                        CheckOnline();
                        return null;
                    } });
                }
            }
            finally { FirstRun.Detecting = false; FirstRun.Retry = false; _changed = true; }
        }

        /// <summary>The setup screen's Check again button.</summary>
        public static void CheckAgain()
        {
            FirstRun.Retry = true;
            Online = null;
            _changed = true;
            CheckOnline();
        }

        /// <summary>Main thread: run the scripted demo request against the demo model.</summary>
        public static bool StartDemo()
        {
            EnsureFirstRun();
            if (Busy || IsCloud) return false;
            NewChat();
            if (_demoSrv == null) _demoSrv = new FirstRun.DemoServer("unity");
            DemoBase = _demoSrv.Start();
            Model = _demoSrv.ModelId;
            ContextSize = 32768;
            Online = true;
            Log("info", AgentCore.T("demo_banner"));
            _demoRun = true;
            if (!Send(FirstRun.DemoRequest)) { _demoRun = false; return false; }
            return true;
        }

        public static void EndDemo()
        {
            if (!InDemo) return;
            DemoBase = null;
            _demoRun = false;
            Model = "";
            ContextSize = 0;
            Online = null;
            CheckOnline();
        }

        /// <summary>Called at the end of every local run (LocalAgent.Run's finally).</summary>
        static void DemoRunEnded()
        {
            if (!_demoRun) return;
            _demoRun = false;
            Log("info", AgentCore.T("demo_done"));
        }
    }
}
