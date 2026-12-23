package PACKAGE_NAME;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * One exported three.js panel game as an app: a full-screen WebView that serves assets/game.html from inside the APK.
 * No INTERNET permission. The page's address is https://appassets.androidplatform.net so it counts as a secure page:
 * Android's WebView hides the Gamepad API from other pages, and localStorage saves need a stable origin.
 * Back = Escape for the game; holding Back asks before leaving. Gamepad state is also mirrored to the page (PadNative)
 * for WebViews that never report a pad themselves.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net", TAG = "PanelGame";
    private WebView web;
    private long backDown = 0;
    private volatile boolean bridge = false;
    private final boolean[] on = new boolean[17];
    private final float[] val = new float[17], axes = new float[4];
    private volatile long padSeen = 0;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        WebView.setWebContentsDebuggingEnabled(true); // chrome://inspect over USB; these are the user's own test builds
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Pad(), "PadNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String scheme = r.getUrl().getScheme();
                if (!"https".equals(scheme) && !"http".equals(scheme)) return null; // blob: and data: belong to the page
                String p = r.getUrl().getPath();
                if (HOST.equals(r.getUrl().getHost()) && ("/".equals(p) || "/index.html".equals(p))) {
                    try { return answer(200, "OK", "text/html", getAssets().open("game.html")); } catch (IOException e) { Log.e(TAG, "game.html", e); }
                }
                return answer(404, "Not Found", "text/plain", new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.d(TAG, m.messageLevel() + " " + m.message()); return true; }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/");
        web.requestFocus();
    }

    private static WebResourceResponse answer(int code, String why, String mime, java.io.InputStream in) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-cache");
        return new WebResourceResponse(mime, "UTF-8", code, why, h, in);
    }

    private static boolean isPad(int src) {
        return (src & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD || (src & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    // W3C "standard" button order, which game.pad() reads
    private static int button(int k) {
        switch (k) {
            case KeyEvent.KEYCODE_BUTTON_A: return 0; case KeyEvent.KEYCODE_BUTTON_B: return 1;
            case KeyEvent.KEYCODE_BUTTON_X: return 2; case KeyEvent.KEYCODE_BUTTON_Y: return 3;
            case KeyEvent.KEYCODE_BUTTON_L1: return 4; case KeyEvent.KEYCODE_BUTTON_R1: return 5;
            case KeyEvent.KEYCODE_BUTTON_L2: return 6; case KeyEvent.KEYCODE_BUTTON_R2: return 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT: case KeyEvent.KEYCODE_BACK: return 8;
            case KeyEvent.KEYCODE_BUTTON_START: case KeyEvent.KEYCODE_MENU: return 9;
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return 10; case KeyEvent.KEYCODE_BUTTON_THUMBR: return 11;
            case KeyEvent.KEYCODE_DPAD_UP: return 12; case KeyEvent.KEYCODE_DPAD_DOWN: return 13;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 14; case KeyEvent.KEYCODE_DPAD_RIGHT: return 15;
            case KeyEvent.KEYCODE_BUTTON_MODE: return 16; default: return -1;
        }
    }

    private synchronized void set(int i, float v) { on[i] = v > 0.12f; val[i] = v; padSeen = padSeen == 0 ? System.currentTimeMillis() : padSeen; }

    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        boolean pad = isPad(e.getSource());
        if (pad) { int i = button(e.getKeyCode()); if (i >= 0 && e.getAction() != KeyEvent.ACTION_MULTIPLE) set(i, e.getAction() == KeyEvent.ACTION_DOWN ? 1f : 0f); }
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (pad) return true; // B's system fallback must not close the game
            if (e.getAction() == KeyEvent.ACTION_DOWN) {
                if (e.getRepeatCount() == 0) backDown = SystemClock.uptimeMillis();
                else if (backDown != 0 && SystemClock.uptimeMillis() - backDown > 700) {
                    backDown = 0;
                    new AlertDialog.Builder(this).setTitle("Leave the game?").setPositiveButton("Leave", (d, x) -> finish()).setNegativeButton("Stay", null).show();
                }
            } else if (e.getAction() == KeyEvent.ACTION_UP && backDown != 0) {
                backDown = 0;
                long t = SystemClock.uptimeMillis();
                web.dispatchKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ESCAPE, 0));
                web.dispatchKeyEvent(new KeyEvent(t, t + 30, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ESCAPE, 0));
            }
            return true;
        }
        return pad && bridge || super.dispatchKeyEvent(e);
    }

    @Override public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (isPad(e.getSource()) && e.getAction() == MotionEvent.ACTION_MOVE) {
            InputDevice d = e.getDevice();
            boolean z = d == null || d.getMotionRange(MotionEvent.AXIS_RZ) != null;
            synchronized (this) {
                axes[0] = e.getAxisValue(MotionEvent.AXIS_X); axes[1] = e.getAxisValue(MotionEvent.AXIS_Y);
                axes[2] = e.getAxisValue(z ? MotionEvent.AXIS_Z : MotionEvent.AXIS_RX); axes[3] = e.getAxisValue(z ? MotionEvent.AXIS_RZ : MotionEvent.AXIS_RY);
            }
            if (d != null && (d.getMotionRange(MotionEvent.AXIS_LTRIGGER) != null || d.getMotionRange(MotionEvent.AXIS_BRAKE) != null)) {
                set(6, Math.max(e.getAxisValue(MotionEvent.AXIS_LTRIGGER), e.getAxisValue(MotionEvent.AXIS_BRAKE)));
                set(7, Math.max(e.getAxisValue(MotionEvent.AXIS_RTRIGGER), e.getAxisValue(MotionEvent.AXIS_GAS)));
            }
            if (d != null && d.getMotionRange(MotionEvent.AXIS_HAT_X) != null) {
                float x = e.getAxisValue(MotionEvent.AXIS_HAT_X), y = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
                set(12, y < -0.5f ? 1 : 0); set(13, y > 0.5f ? 1 : 0); set(14, x < -0.5f ? 1 : 0); set(15, x > 0.5f ? 1 : 0);
            }
            if (bridge) return true;
        }
        return super.dispatchGenericMotionEvent(e);
    }

    final class Pad {
        @JavascriptInterface public String state() {
            synchronized (MainActivity.this) {
                if (padSeen == 0) return "null";
                StringBuilder b = new StringBuilder("{\"since\":").append(padSeen).append(",\"axes\":[");
                for (int i = 0; i < 4; i++) b.append(i > 0 ? "," : "").append(axes[i]);
                b.append("],\"buttons\":[");
                for (int i = 0; i < 17; i++) b.append(i > 0 ? "," : "").append(val[i]);
                return b.append("]}").toString();
            }
        }
        @JavascriptInterface public void use(boolean yes) { bridge = yes; }
    }

    @SuppressWarnings("deprecation")
    @Override public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (!has) return;
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
