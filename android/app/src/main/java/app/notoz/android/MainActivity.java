package app.notoz.android;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.Display;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

public class MainActivity extends BridgeActivity {

    private static final int REQUEST_RECORD_AUDIO_PERMISSION = 712;
    private String pendingSharedDataJson = null;
    private SpeechRecognizer speechRecognizer = null;
    private android.os.Handler restartHandler = null;
    private Runnable pendingRestartRunnable = null;
    private File pendingApkInstallFile = null;
    private volatile int lastInsetTopCss = 0;
    private volatile int lastInsetBottomCss = 0;
    private volatile int lastImeHeightCss = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);

        Window window = getWindow();

        // ── 1. True Edge-to-Edge: Draw behind Status Bar & Navigation Bar ──
        WindowCompat.setDecorFitsSystemWindows(window, false);

        window.clearFlags(
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS |
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION
        );
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);

        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        // Disable Android 10+ (API 29+) contrast scrim so navbar is 100% transparent
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }

        // Allow drawing into cutout / notch / punch-hole area
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        // ── 2. 120Hz to 144Hz High-Refresh-Rate Display Mode Negotiation ──
        float resolvedMaxRate = 60.0f;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                Display display = getWindowManager().getDefaultDisplay();
                Display.Mode[] modes = display.getSupportedModes();
                Display.Mode maxMode = null;
                for (Display.Mode mode : modes) {
                    if (mode.getRefreshRate() > resolvedMaxRate) {
                        resolvedMaxRate = mode.getRefreshRate();
                        maxMode = mode;
                    }
                }
                if (maxMode != null) {
                    WindowManager.LayoutParams lp = window.getAttributes();
                    lp.preferredDisplayModeId = maxMode.getModeId();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        try {
                            java.lang.reflect.Field minField = WindowManager.LayoutParams.class.getField("preferredMinDisplayRefreshRate");
                            java.lang.reflect.Field maxField = WindowManager.LayoutParams.class.getField("preferredMaxDisplayRefreshRate");
                            minField.setFloat(lp, resolvedMaxRate);
                            maxField.setFloat(lp, resolvedMaxRate);
                        } catch (Throwable ignored) {}
                    }
                    window.setAttributes(lp);
                }
            } catch (Exception ignored) {}
        }

        final float finalMaxRate = resolvedMaxRate;

        // Clean up any leftover update APK from previous runs
        try {
            File staleApk = new File(getCacheDir(), "notoz-update.apk");
            if (staleApk.exists()) {
                //noinspection ResultOfMethodCallIgnored
                staleApk.delete();
            }
        } catch (Exception ignored) {}

        // Exact System Cutout, Status/Nav Bar, and IME Insets Bridge
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(window.getDecorView(), (v, insets) -> {
            float density = getResources().getDisplayMetrics().density;
            if (density <= 0f) density = 1f;
            androidx.core.graphics.Insets sysTop = insets.getInsets(
                    androidx.core.view.WindowInsetsCompat.Type.statusBars()
                    | androidx.core.view.WindowInsetsCompat.Type.displayCutout()
            );
            androidx.core.graphics.Insets navBottom = insets.getInsets(
                    androidx.core.view.WindowInsetsCompat.Type.navigationBars()
            );
            androidx.core.graphics.Insets ime = insets.getInsets(
                    androidx.core.view.WindowInsetsCompat.Type.ime()
            );
            lastInsetTopCss = Math.round(sysTop.top / density);
            lastInsetBottomCss = Math.round(navBottom.bottom / density);
            lastImeHeightCss = Math.round(ime.bottom / density);
            pushSystemInsetsToWebView();
            return insets;
        });

        // Apply WebView stability, refresh rate, and performance hardening
        if (getBridge() != null) {
            WebView webView = getBridge().getWebView();
            if (webView != null) {
                // Ensure WebView background is transparent so app wallpaper shines through edge-to-edge
                webView.setBackgroundColor(Color.TRANSPARENT);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && finalMaxRate > 60.0f) {
                    try {
                        java.lang.reflect.Method setFrameRateMethod = View.class.getMethod("setFrameRate", float.class, int.class);
                        setFrameRateMethod.invoke(window.getDecorView(), finalMaxRate, 0);
                        setFrameRateMethod.invoke(webView, finalMaxRate, 0);
                    } catch (Throwable ignored) {}
                }

                // Native Feature Bridge: Downloads, Monet, Speech, Share, System UI
                webView.addJavascriptInterface(new NotozNativeBridge(), "NotozNativeBridge");
                webView.addJavascriptInterface(new NotozNativeBridge(), "AndroidSystemUI");

                WebSettings settings = webView.getSettings();

                // ── Performance ──
                settings.setCacheMode(WebSettings.LOAD_DEFAULT);
                settings.setDomStorageEnabled(true);
                settings.setDatabaseEnabled(true);
                settings.setAllowFileAccess(true);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    settings.setOffscreenPreRaster(true);
                }
                if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
                    // Notoz manages Dark/Light/MD3E/Nothing themes directly in CSS
                    WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false);
                }
                settings.setGeolocationEnabled(false);

                try {
                    android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);
                } catch (Exception ignored) {}

                // ── JavaScript ──
                settings.setJavaScriptEnabled(true);
                settings.setJavaScriptCanOpenWindowsAutomatically(false);

                // ── Rendering ──
                settings.setLoadWithOverviewMode(true);
                settings.setUseWideViewPort(true);
                settings.setSupportMultipleWindows(false);

                // ── Text / Encoding ──
                settings.setDefaultTextEncodingName("UTF-8");

                // ── Media ──
                settings.setMediaPlaybackRequiresUserGesture(false);

                // ── Mixed content: block (all HTTPS) ──
                settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

                // ── Safe browsing ──
                settings.setSafeBrowsingEnabled(true);

                // ── Prevent horizontal scroll bounce ──
                webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);

                // ── Hardware acceleration & renderer priority ──
                webView.setLayerType(WebView.LAYER_TYPE_HARDWARE, null);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
                }
            }
        }

        // Process any initial share intent
        handleIncomingShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingShareIntent(intent);
    }

    private void handleIncomingShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        String type = intent.getType();

        if (Intent.ACTION_SEND.equals(action) && type != null) {
            try {
                JSONObject payload = new JSONObject();
                payload.put("action", "share");
                payload.put("type", type);

                if (intent.hasExtra(Intent.EXTRA_SUBJECT)) {
                    payload.put("title", intent.getStringExtra(Intent.EXTRA_SUBJECT));
                } else if (intent.hasExtra(Intent.EXTRA_TITLE)) {
                    payload.put("title", intent.getStringExtra(Intent.EXTRA_TITLE));
                }

                if (type.startsWith("text/")) {
                    String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
                    payload.put("text", sharedText != null ? sharedText : "");
                } else if (type.startsWith("image/")) {
                    Uri imageUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                    if (imageUri != null) {
                        JSONArray images = new JSONArray();
                        String base64Data = readUriAsBase64(imageUri);
                        if (base64Data != null) {
                            images.put(base64Data);
                        }
                        payload.put("images", images);
                    }
                    if (intent.hasExtra(Intent.EXTRA_TEXT)) {
                        payload.put("text", intent.getStringExtra(Intent.EXTRA_TEXT));
                    }
                }

                pendingSharedDataJson = payload.toString();
                dispatchPendingSharedData();
            } catch (Exception e) {
                e.printStackTrace();
            }
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action) && type != null && type.startsWith("image/")) {
            try {
                ArrayList<Uri> imageUris = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (imageUris != null && !imageUris.isEmpty()) {
                    JSONObject payload = new JSONObject();
                    payload.put("action", "share");
                    payload.put("type", type);
                    if (intent.hasExtra(Intent.EXTRA_TEXT)) {
                        payload.put("text", intent.getStringExtra(Intent.EXTRA_TEXT));
                    }
                    JSONArray images = new JSONArray();
                    for (Uri uri : imageUris) {
                        String b64 = readUriAsBase64(uri);
                        if (b64 != null) images.put(b64);
                    }
                    payload.put("images", images);
                    pendingSharedDataJson = payload.toString();
                    dispatchPendingSharedData();
                }
            } catch (Exception e) {
                e.printStackTrace();
            }
        }
    }

    private String readUriAsBase64(Uri uri) {
        try (InputStream is = getContentResolver().openInputStream(uri);
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            if (is == null) return null;
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) {
                baos.write(buf, 0, n);
            }
            String mime = getContentResolver().getType(uri);
            if (mime == null) mime = "image/png";
            String b64 = android.util.Base64.encodeToString(baos.toByteArray(), android.util.Base64.NO_WRAP);
            return "data:" + mime + ";base64," + b64;
        } catch (Exception e) {
            return null;
        }
    }

    private void dispatchPendingSharedData() {
        if (pendingSharedDataJson == null || getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            final String json = pendingSharedDataJson;
            runOnUiThread(() -> {
                webView.evaluateJavascript(
                    "(function(){" +
                    "  try { sessionStorage.setItem('notoz_pending_share', JSON.stringify(" + json + ")); } catch(e){}" +
                    "  if (typeof window.onNotozNativeShare === 'function') { window.onNotozNativeShare(" + json + "); }" +
                    "})();",
                    null
                );
            });
        }
    }

    private void startListening(String language) {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.destroy();
            } catch (Exception ignored) {}
        }

        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        if (language != null && !language.trim().isEmpty()) {
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
        }

        speechRecognizer.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                dispatchSpeechEvent("listening", "");
            }

            @Override
            public void onBeginningOfSpeech() {
                dispatchSpeechEvent("speaking", "");
            }

            @Override
            public void onRmsChanged(float rmsdB) {}

            @Override
            public void onBufferReceived(byte[] buffer) {}

            @Override
            public void onEndOfSpeech() {
                dispatchSpeechEvent("end", "");
            }

            @Override
            public void onError(int error) {
                dispatchSpeechEvent("error", String.valueOf(error));
            }

            @Override
            public void onResults(Bundle results) {
                ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    dispatchSpeechTranscription(matches.get(0), true);
                }
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    dispatchSpeechTranscription(matches.get(0), false);
                }
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        });

        speechRecognizer.startListening(intent);
    }

    private void stopListening() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.stopListening();
                speechRecognizer.destroy();
            } catch (Exception ignored) {}
            speechRecognizer = null;
        }
        dispatchSpeechEvent("stopped", "");
    }

    private void dispatchSpeechEvent(String event, String payload) {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            runOnUiThread(() -> {
                webView.evaluateJavascript(
                    "if (window.onSpeechEvent) { window.onSpeechEvent('" + event + "', '" + payload + "'); }",
                    null
                );
            });
        }
    }

    private void dispatchSpeechTranscription(String text, boolean isFinal) {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            try {
                JSONObject json = new JSONObject();
                json.put("text", text);
                json.put("isFinal", isFinal);
                final String jsonStr = json.toString();
                runOnUiThread(() -> {
                    webView.evaluateJavascript(
                        "if (window.onSpeechTranscription) { window.onSpeechTranscription(" + jsonStr + "); }",
                        null
                    );
                });
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_RECORD_AUDIO_PERMISSION) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startListening(null);
            } else {
                dispatchSpeechEvent("permission_denied", "");
            }
        }
    }

    @Override
    public void onDestroy() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.destroy();
            } catch (Exception ignored) {}
            speechRecognizer = null;
        }
        super.onDestroy();
    }

    public class NotozNativeBridge {
        // ── 0. System UI Bridge: Dynamic Status Bar & Navigation Bar Theming ──
        @JavascriptInterface
        public void setLightBars(boolean isLight) {
            runOnUiThread(() -> {
                try {
                    Window window = getWindow();
                    if (window != null) {
                        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
                        if (controller != null) {
                            controller.setAppearanceLightStatusBars(isLight);
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                controller.setAppearanceLightNavigationBars(isLight);
                            }
                        }
                    }
                } catch (Exception ignored) {}
            });
        }

        // ── 1. Downloads Bridge ──
        @JavascriptInterface
        public boolean saveNoteToDownloads(String filename, String content, String mimeType, boolean isBase64) {
            try {
                byte[] data;
                if (isBase64) {
                    data = android.util.Base64.decode(content, android.util.Base64.DEFAULT);
                } else {
                    data = content.getBytes(StandardCharsets.UTF_8);
                }

                String cleanFilename = (filename != null && !filename.trim().isEmpty()) ? filename.trim() : "Note.txt";
                String cleanMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "text/plain";

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    android.content.ContentValues values = new android.content.ContentValues();
                    values.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, cleanFilename);
                    values.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, cleanMime);
                    values.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/Notoz");

                    android.net.Uri uri = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                            if (os != null) {
                                os.write(data);
                                os.flush();
                            }
                        }
                    }
                } else {
                    File downloadDir = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
                    File notozDir = new File(downloadDir, "Notoz");
                    if (!notozDir.exists()) notozDir.mkdirs();
                    File file = new File(notozDir, cleanFilename);
                    try (FileOutputStream fos = new FileOutputStream(file)) {
                        fos.write(data);
                        fos.flush();
                    }
                    android.media.MediaScannerConnection.scanFile(MainActivity.this, new String[]{file.getAbsolutePath()}, null, null);
                }

                runOnUiThread(() -> {
                    Toast.makeText(MainActivity.this, "Saved to Downloads/Notoz/" + cleanFilename, Toast.LENGTH_LONG).show();
                });
                return true;
            } catch (Exception e) {
                runOnUiThread(() -> {
                    Toast.makeText(MainActivity.this, "Download failed: " + e.getMessage(), Toast.LENGTH_LONG).show();
                });
                return false;
            }
        }

        // ── 2. Monet Dynamic Colors for MD3E (Android 12+ / API 31+) ──
        @JavascriptInterface
        public String getMonetColorsJson() {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    int idAccent500 = getResources().getIdentifier("system_accent1_500", "color", "android");
                    if (idAccent500 != 0) {
                        int accent1_500 = ContextCompat.getColor(MainActivity.this, idAccent500);
                        int r = (accent1_500 >> 16) & 0xFF;
                        int g = (accent1_500 >> 8) & 0xFF;
                        int b = accent1_500 & 0xFF;

                        JSONObject json = new JSONObject();
                        json.put("supported", true);
                        json.put("seedHex", String.format("#%02X%02X%02X", r, g, b));
                        json.put("r", r);
                        json.put("g", g);
                        json.put("b", b);
                        json.put("accent1_500", String.format("#%06X", (0xFFFFFF & accent1_500)));

                        int idAccent100 = getResources().getIdentifier("system_accent1_100", "color", "android");
                        if (idAccent100 != 0) {
                            json.put("accent1_100", String.format("#%06X", (0xFFFFFF & ContextCompat.getColor(MainActivity.this, idAccent100))));
                        }
                        int idAccent900 = getResources().getIdentifier("system_accent1_900", "color", "android");
                        if (idAccent900 != 0) {
                            json.put("accent1_900", String.format("#%06X", (0xFFFFFF & ContextCompat.getColor(MainActivity.this, idAccent900))));
                        }
                        return json.toString();
                    }
                }
            } catch (Exception ignored) {}
            return "{\"supported\":false}";
        }

        // ── 3. Speech-to-Text Dictation ──
        @JavascriptInterface
        public boolean isSpeechRecognitionAvailable() {
            return SpeechRecognizer.isRecognitionAvailable(MainActivity.this);
        }

        @JavascriptInterface
        public void startSpeechRecognition(String language) {
            runOnUiThread(() -> {
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                        != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[]{Manifest.permission.RECORD_AUDIO},
                        REQUEST_RECORD_AUDIO_PERMISSION
                    );
                    return;
                }
                MainActivity.this.startListening(language);
            });
        }

        @JavascriptInterface
        public void stopSpeechRecognition() {
            runOnUiThread(() -> MainActivity.this.stopListening());
        }

        // ── 4. Shared Intent Payload ──
        @JavascriptInterface
        public String getPendingSharedData() {
            String data = pendingSharedDataJson;
            pendingSharedDataJson = null;
            return data != null ? data : "";
        }

        // ── 4b. Native Device Info (Form Factor & OS) ──
        @JavascriptInterface
        public String getDeviceInfo() {
            try {
                int swDp = getResources().getConfiguration().smallestScreenWidthDp;
                boolean isTablet = swDp >= 600;
                org.json.JSONObject obj = new org.json.JSONObject();
                obj.put("isNative", true);
                obj.put("platform", "android");
                obj.put("smallestScreenWidthDp", swDp);
                obj.put("isTablet", isTablet);
                obj.put("isPhone", !isTablet);
                obj.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
                obj.put("model", Build.MODEL != null ? Build.MODEL : "");
                obj.put("sdkInt", Build.VERSION.SDK_INT);
                return obj.toString();
            } catch (Exception e) {
                return "{\"isNative\":true,\"platform\":\"android\",\"isTablet\":false,\"isPhone\":true}";
            }
        }

        // ── 5. Cold Process Restart After OTA Update ──
        @JavascriptInterface
        public boolean scheduleAppRestart(int delayMs) {
            try {
                final long clampedDelay = Math.max(50L, Math.min(delayMs, 5000L));
                runOnUiThread(() -> {
                    if (restartHandler == null) {
                        restartHandler = new android.os.Handler(android.os.Looper.getMainLooper());
                    }
                    if (pendingRestartRunnable != null) {
                        restartHandler.removeCallbacks(pendingRestartRunnable);
                    }
                    pendingRestartRunnable = () -> launchPhoenixRestartNow();
                    restartHandler.postDelayed(pendingRestartRunnable, clampedDelay);
                });
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public void cancelScheduledRestart() {
            runOnUiThread(() -> {
                if (restartHandler != null && pendingRestartRunnable != null) {
                    restartHandler.removeCallbacks(pendingRestartRunnable);
                    pendingRestartRunnable = null;
                }
            });
        }

        @JavascriptInterface
        public void restartApp() {
            runOnUiThread(() -> launchPhoenixRestartNow());
        }

        @JavascriptInterface
        public String getSystemInsetsJson() {
            return "{\"top\":" + lastInsetTopCss
                    + ",\"bottom\":" + lastInsetBottomCss
                    + ",\"ime\":" + lastImeHeightCss + "}";
        }

        @JavascriptInterface
        public void haptic(String type) {
            final String mode = type != null ? type.toLowerCase(java.util.Locale.US) : "tick";
            runOnUiThread(() -> {
                if (getBridge() == null || getBridge().getWebView() == null) return;
                View target = getBridge().getWebView();
                int code = android.view.HapticFeedbackConstants.CLOCK_TICK;
                switch (mode) {
                    case "medium":
                    case "click":
                        code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                                ? android.view.HapticFeedbackConstants.CONTEXT_CLICK
                                : android.view.HapticFeedbackConstants.VIRTUAL_KEY;
                        break;
                    case "heavy":
                    case "long":
                        code = android.view.HapticFeedbackConstants.LONG_PRESS;
                        break;
                    case "confirm":
                    case "success":
                        code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                                ? android.view.HapticFeedbackConstants.CONFIRM
                                : android.view.HapticFeedbackConstants.KEYBOARD_TAP;
                        break;
                    case "reject":
                    case "error":
                        code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                                ? android.view.HapticFeedbackConstants.REJECT
                                : android.view.HapticFeedbackConstants.LONG_PRESS;
                        break;
                    default:
                        code = android.view.HapticFeedbackConstants.CLOCK_TICK;
                        break;
                }
                target.performHapticFeedback(code);
            });
        }

        @JavascriptInterface
        public boolean sendDiagnosticEmail(String toEmail, String subject, String body, String filename, String jsonContent) {
            try {
                String cleanFilename = (filename != null && !filename.trim().isEmpty())
                        ? filename.trim()
                        : "notoz-diagnostic.json";
                String payload = (jsonContent != null) ? jsonContent : "{}";
                byte[] data = payload.getBytes(StandardCharsets.UTF_8);

                // 1. Export a copy to Downloads/Notoz
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    android.content.ContentValues values = new android.content.ContentValues();
                    values.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, cleanFilename);
                    values.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    values.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/Notoz");

                    android.net.Uri dlUri = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (dlUri != null) {
                        try (OutputStream os = getContentResolver().openOutputStream(dlUri)) {
                            if (os != null) {
                                os.write(data);
                                os.flush();
                            }
                        }
                    }
                } else {
                    File downloadDir = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
                    File notozDir = new File(downloadDir, "Notoz");
                    if (!notozDir.exists()) notozDir.mkdirs();
                    File dlFile = new File(notozDir, cleanFilename);
                    try (FileOutputStream fos = new FileOutputStream(dlFile)) {
                        fos.write(data);
                        fos.flush();
                    }
                    android.media.MediaScannerConnection.scanFile(MainActivity.this, new String[]{dlFile.getAbsolutePath()}, null, null);
                }

                // 2. Stage attachment in cacheDir and share via FileProvider
                File cacheFile = new File(getCacheDir(), cleanFilename);
                try (FileOutputStream fos = new FileOutputStream(cacheFile)) {
                    fos.write(data);
                    fos.flush();
                }

                Uri contentUri = androidx.core.content.FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        cacheFile
                );

                String targetEmail = (toEmail != null && !toEmail.trim().isEmpty())
                        ? toEmail.trim()
                        : "webgdev25@gmail.com";
                String mailSubject = (subject != null && !subject.trim().isEmpty())
                        ? subject.trim()
                        : "Notoz Android Diagnostic Report";
                String deviceLine = "Device: " + Build.MANUFACTURER + " " + Build.MODEL
                        + " (Android " + Build.VERSION.RELEASE + ", API " + Build.VERSION.SDK_INT + ")";
                String mailBody = (body != null ? body : "") + "\n" + deviceLine + "\n";

                runOnUiThread(() -> {
                    try {
                        Intent sendIntent = new Intent(Intent.ACTION_SEND);
                        sendIntent.setType("message/rfc822");
                        sendIntent.putExtra(Intent.EXTRA_EMAIL, new String[]{targetEmail});
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, mailSubject);
                        sendIntent.putExtra(Intent.EXTRA_TEXT, mailBody);
                        sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                        sendIntent.setClipData(android.content.ClipData.newRawUri("", contentUri));
                        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                        android.content.pm.PackageManager pm = getPackageManager();
                        if (pm.queryIntentActivities(sendIntent, 0).isEmpty()) {
                            sendIntent.setType("*/*");
                        }

                        if (!pm.queryIntentActivities(sendIntent, 0).isEmpty()) {
                            startActivity(Intent.createChooser(sendIntent, "Send Diagnostic Report"));
                        } else {
                            Intent mailtoIntent = new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + Uri.encode(targetEmail)));
                            mailtoIntent.putExtra(Intent.EXTRA_SUBJECT, mailSubject);
                            mailtoIntent.putExtra(Intent.EXTRA_TEXT, mailBody);
                            startActivity(Intent.createChooser(mailtoIntent, "Send Diagnostic Report"));
                        }
                    } catch (Exception launchErr) {
                        Toast.makeText(MainActivity.this, "Could not open mail app: " + launchErr.getMessage(), Toast.LENGTH_LONG).show();
                    }
                });
                return true;
            } catch (Exception e) {
                runOnUiThread(() -> {
                    Toast.makeText(MainActivity.this, "Diagnostic export failed: " + e.getMessage(), Toast.LENGTH_LONG).show();
                });
                return false;
            }
        }

        @JavascriptInterface
        public boolean downloadAndInstallApk(String apkUrl) {
            if (apkUrl == null || apkUrl.trim().isEmpty()) {
                notifyApkDone(false, "Missing APK download URL");
                return false;
            }
            new Thread(() -> {
                java.net.HttpURLConnection conn = null;
                try {
                    String currentUrl = apkUrl.trim();
                    for (int redirects = 0; redirects < 6; redirects++) {
                        java.net.URL url = new java.net.URL(currentUrl);
                        if (!isAllowedApkUrl(url, redirects == 0)) {
                            notifyApkDone(false, "Blocked untrusted APK download URL");
                            return;
                        }
                        conn = (java.net.HttpURLConnection) url.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(15000);
                        conn.setReadTimeout(30000);
                        conn.setRequestProperty("User-Agent", "Notoz-Android-Updater");
                        int code = conn.getResponseCode();
                        if (code == java.net.HttpURLConnection.HTTP_MOVED_PERM
                                || code == java.net.HttpURLConnection.HTTP_MOVED_TEMP
                                || code == java.net.HttpURLConnection.HTTP_SEE_OTHER
                                || code == 307 || code == 308) {
                            String next = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (next == null || next.isEmpty()) break;
                            currentUrl = new java.net.URL(url, next).toString();
                            continue;
                        }
                        break;
                    }

                    if (conn == null || conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                        int errCode = conn != null ? conn.getResponseCode() : 0;
                        notifyApkDone(false, "APK download failed (HTTP " + errCode + ")");
                        return;
                    }

                    long totalBytes = conn.getContentLengthLong();
                    File outFile = new File(getCacheDir(), "notoz-update.apk");
                    try (InputStream in = conn.getInputStream();
                         FileOutputStream out = new FileOutputStream(outFile)) {
                        byte[] buf = new byte[16384];
                        long downloaded = 0;
                        int lastPct = -1;
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            out.write(buf, 0, n);
                            downloaded += n;
                            if (totalBytes > 0) {
                                int pct = (int) Math.min(99, (downloaded * 100L) / totalBytes);
                                if (pct != lastPct) {
                                    lastPct = pct;
                                    notifyApkProgress(pct);
                                }
                            }
                        }
                        out.flush();
                    }

                    notifyApkProgress(100);
                    String verifyError = verifyDownloadedApk(outFile);
                    if (verifyError != null) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                        notifyApkDone(false, verifyError);
                        return;
                    }
                    runOnUiThread(() -> triggerApkInstall(outFile));
                    notifyApkDone(true, "");
                } catch (Exception e) {
                    notifyApkDone(false, e.getMessage() != null ? e.getMessage() : "APK download failed");
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }).start();
            return true;
        }
    }

    private void pushSystemInsetsToWebView() {
        runOnUiThread(() -> {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            String js = "(function(){var r=document.documentElement.style;"
                    + "r.setProperty('--android-inset-top','" + lastInsetTopCss + "px');"
                    + "r.setProperty('--android-inset-bottom','" + lastInsetBottomCss + "px');"
                    + "r.setProperty('--android-ime-height','" + lastImeHeightCss + "px');"
                    + "})();";
            getBridge().getWebView().evaluateJavascript(js, null);
        });
    }

    private void notifyApkProgress(int percent) {
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                        "window.__onApkUpdateProgress && window.__onApkUpdateProgress(" + percent + ");",
                        null
                );
            }
        });
    }

    private void notifyApkDone(boolean ok, String errorMsg) {
        String escaped = JSONObject.quote(errorMsg != null ? errorMsg : "");
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                        "window.__onApkUpdateDone && window.__onApkUpdateDone(" + ok + ", " + escaped + ");",
                        null
                );
            }
        });
    }

    private boolean isAllowedApkUrl(java.net.URL url, boolean isInitial) {
        if (url == null || !"https".equalsIgnoreCase(url.getProtocol())) return false;
        String host = url.getHost() != null ? url.getHost().toLowerCase(java.util.Locale.US) : "";
        if (isInitial) {
            String path = url.getPath() != null ? url.getPath() : "";
            return "github.com".equals(host) && path.startsWith("/Coding-Chandra/Project-Scorpio/");
        }
        return "github.com".equals(host) || host.endsWith(".githubusercontent.com");
    }

    @SuppressWarnings("deprecation")
    private java.util.Set<String> extractCertDigests(android.content.pm.PackageInfo pkgInfo) {
        java.util.Set<String> digests = new java.util.HashSet<>();
        if (pkgInfo == null) return digests;
        try {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            android.content.pm.Signature[] sigs = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && pkgInfo.signingInfo != null) {
                sigs = pkgInfo.signingInfo.hasMultipleSigners()
                        ? pkgInfo.signingInfo.getApkContentsSigners()
                        : pkgInfo.signingInfo.getSigningCertificateHistory();
            } else {
                sigs = pkgInfo.signatures;
            }
            if (sigs != null) {
                for (android.content.pm.Signature sig : sigs) {
                    if (sig == null) continue;
                    byte[] hash = md.digest(sig.toByteArray());
                    StringBuilder sb = new StringBuilder(hash.length * 2);
                    for (byte b : hash) sb.append(String.format(java.util.Locale.US, "%02x", b));
                    digests.add(sb.toString());
                }
            }
        } catch (Exception ignored) {}
        return digests;
    }

    @SuppressWarnings("deprecation")
    private String verifyDownloadedApk(File apkFile) {
        try {
            android.content.pm.PackageManager pm = getPackageManager();
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES
                    : android.content.pm.PackageManager.GET_SIGNATURES;

            android.content.pm.PackageInfo archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);
            if (archiveInfo == null) return "Corrupted or invalid APK file";
            if (!getPackageName().equals(archiveInfo.packageName)) {
                return "APK package mismatch: " + archiveInfo.packageName;
            }

            android.content.pm.PackageInfo installedInfo = pm.getPackageInfo(getPackageName(), flags);
            long archiveVer = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? archiveInfo.getLongVersionCode()
                    : archiveInfo.versionCode;
            long installedVer = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? installedInfo.getLongVersionCode()
                    : installedInfo.versionCode;
            if (archiveVer < installedVer) {
                return "Blocked APK downgrade (" + archiveVer + " < " + installedVer + ")";
            }

            java.util.Set<String> installedCerts = extractCertDigests(installedInfo);
            java.util.Set<String> archiveCerts = extractCertDigests(archiveInfo);
            if (installedCerts.isEmpty() || archiveCerts.isEmpty()) {
                return "Could not verify APK signing certificate";
            }
            boolean certMatches = false;
            for (String c : archiveCerts) {
                if (installedCerts.contains(c)) {
                    certMatches = true;
                    break;
                }
            }
            if (!certMatches) {
                return "APK signing certificate mismatch";
            }
            return null;
        } catch (Exception e) {
            return "APK verification failed: " + (e.getMessage() != null ? e.getMessage() : "unknown error");
        }
    }

    private void triggerApkInstall(File apkFile) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                pendingApkInstallFile = apkFile;
                Toast.makeText(this, "Allow Notoz to install updates, then return to complete.", Toast.LENGTH_LONG).show();
                Intent permIntent = new Intent(
                        android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(permIntent);
                return;
            }
            pendingApkInstallFile = null;
            Uri apkUri = androidx.core.content.FileProvider.getUriForFile(
                    this,
                    getPackageName() + ".fileprovider",
                    apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(installIntent);
        } catch (Exception e) {
            Toast.makeText(this, "Could not launch installer: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingApkInstallFile != null && pendingApkInstallFile.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getPackageManager().canRequestPackageInstalls()) {
                File f = pendingApkInstallFile;
                pendingApkInstallFile = null;
                triggerApkInstall(f);
            }
        }
    }

    private void launchPhoenixRestartNow() {
        try {
            Intent relaunchIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (relaunchIntent == null) {
                relaunchIntent = new Intent(this, MainActivity.class);
            }
            relaunchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);

            Intent phoenixIntent = new Intent(this, PhoenixRestartActivity.class);
            phoenixIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
            phoenixIntent.putExtra(PhoenixRestartActivity.EXTRA_MAIN_PID, android.os.Process.myPid());
            phoenixIntent.putExtra(PhoenixRestartActivity.EXTRA_RESTART_INTENT, relaunchIntent);

            startActivity(phoenixIntent);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                overrideActivityTransition(OVERRIDE_TRANSITION_OPEN, 0, 0);
            } else {
                @SuppressWarnings("deprecation")
                Runnable noAnim = () -> overridePendingTransition(0, 0);
                noAnim.run();
            }
            finishAffinity();
        } catch (Exception ignored) {}
    }
}
