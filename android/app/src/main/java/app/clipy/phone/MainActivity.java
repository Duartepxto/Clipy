package app.clipy.phone;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.util.ArrayList;

/**
 * O Clipy no telemóvel: uma janela para a app do telemóvel que o teu computador serve
 * (na rede de casa ou no Tailscale). Lembra-se do computador; se ele não responder,
 * mostra uma página própria em vez do erro do browser. Também dá à app duas coisas que
 * um navegador não dá numa ligação http: reconhecimento de voz (para as chamadas com os
 * agentes) e a câmara (para ler o QR do computador).
 */
public class MainActivity extends Activity {
    private static final String SETUP = "file:///android_asset/setup.html";
    private static final String OFFLINE = "file:///android_asset/offline.html";
    private static final int FILES = 7, MIC = 8, CAM = 9, WEBPERM = 10;

    private WebView web;
    private WebView accessWeb;
    private String pendingPair = "";
    private final Bridge bridge = new Bridge();
    private SharedPreferences prefs;
    private ValueCallback<Uri[]> pendingFiles;
    private PermissionRequest pendingWebPermission;
    private SpeechRecognizer recognizer;
    private String pendingListenLang;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("clipy", MODE_PRIVATE);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(11, 10, 8));
        root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(0xFF0B0A08);
        root.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        applyInsets();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setUserAgentString(s.getUserAgentString() + " ClipyAndroid/0.4");
        web.addJavascriptInterface(bridge, "ClipyAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pushInsets();
                if (sameOrigin(Uri.parse(url), prefs.getString("server", "")) && !pendingPair.isEmpty()) {
                    final String code = pendingPair;
                    view.evaluateJavascript("Boolean(document.getElementById('root'))", value -> {
                        if ("true".equals(value) && code.equals(pendingPair)) pendingPair = "";
                    });
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                String server = prefs.getString("server", "");
                String team = prefs.getString("accessTeam", "");
                if (!team.isEmpty() && sameOrigin(u, team)) {
                    if (req.isForMainFrame()) showAccessLogin(u, server, team);
                    return true;
                }
                if ("http".equals(u.getScheme()) || "https".equals(u.getScheme())) {
                    if (sameOrigin(u, server)) return false;
                    if (req.isForMainFrame()) startActivity(new Intent(Intent.ACTION_VIEW, u));
                    return true;
                }
                return !SETUP.equals(u.toString().split("#", 2)[0]) && !OFFLINE.equals(u.toString());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame() && !req.getUrl().toString().startsWith("file:")) showOffline();
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (pendingFiles != null) pendingFiles.onReceiveValue(null);
                pendingFiles = cb;
                Intent i = params.createIntent();
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(i, FILES); } catch (Exception e) { pendingFiles = null; return false; }
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest req) {
                // a câmara só serve as páginas da própria app (ler o QR); o microfone, só o do computador emparelhado
                runOnUiThread(() -> {
                    boolean own = req.getOrigin() != null && "file".equals(req.getOrigin().getScheme());
                    ArrayList<String> grant = new ArrayList<>(), need = new ArrayList<>();
                    for (String r : req.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && sameOrigin(req.getOrigin(), prefs.getString("server", ""))) { grant.add(r); if (!has(Manifest.permission.RECORD_AUDIO)) need.add(Manifest.permission.RECORD_AUDIO); }
                        else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && own) { grant.add(r); if (!has(Manifest.permission.CAMERA)) need.add(Manifest.permission.CAMERA); }
                    }
                    if (grant.isEmpty()) { req.deny(); return; }
                    if (need.isEmpty()) { req.grant(grant.toArray(new String[0])); return; }
                    pendingWebPermission = req;
                    requestPermissions(need.toArray(new String[0]), WEBPERM);
                });
            }
        });

        if (state != null && prefs.getString("accessTeam", "").isEmpty()) web.restoreState(state);
        else open(getIntent());
    }

    private boolean has(String perm) {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
    }

    /** Abre o que o link pede (clipy://pair), o computador guardado, ou o ecrã de ligar. */
    private void open(Intent intent) {
        Uri data = intent != null ? intent.getData() : null;
        if (data != null && "clipy".equals(data.getScheme())) {
            String u = data.getQueryParameter("u"), c = data.getQueryParameter("c");
            if ("pair".equals(data.getHost()) && u != null && c != null) { connect(u, c, data.getQueryParameter("a")); return; }
        }
        loadComputer();
    }

    private static boolean sameOrigin(Uri url, String origin) {
        Uri expected = Uri.parse(origin);
        return url != null && expected.getHost() != null && expected.getScheme() != null && expected.getHost().equalsIgnoreCase(url.getHost())
            && expected.getScheme().equalsIgnoreCase(url.getScheme())
            && (url.getPort() == expected.getPort()
                || ("https".equals(url.getScheme()) && url.getPort() == 443 && expected.getPort() == -1))
            && url.getUserInfo() == null;
    }

    private void loadComputer() {
        dismissAccessLogin();
        String server = prefs.getString("server", null);
        boolean managed = !prefs.getString("accessTeam", "").isEmpty();
        // A origem remota e os iframes que ela mostra não recebem a ponte Java.
        if (managed && server != null) web.removeJavascriptInterface("ClipyAndroid");
        else web.addJavascriptInterface(bridge, "ClipyAndroid");
        web.loadUrl(server == null ? SETUP : server + "/" + (pendingPair.isEmpty() ? "" : "#pair=" + pendingPair));
    }

    private void connect(String url, String code, String team) {
        String u = url.trim();
        if (!u.startsWith("http://") && !u.startsWith("https://")) u = "http://" + u;
        if (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        if (!u.matches("^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$")) return;
        Uri origin = Uri.parse(u);
        if (origin.getPort() > 65535 || origin.getPort() == 0) return;
        if ("http".equals(origin.getScheme()) && origin.getPort() == -1 && !origin.getHost().contains(".")) u += ":8878";
        if (team == null || !u.startsWith("https://") || !team.matches("^https://[a-z0-9-]+[.]cloudflareaccess[.]com$")) team = "";
        prefs.edit().putString("server", u).putString("accessTeam", team).apply();
        pendingPair = code == null ? "" : code.replaceAll("[^A-Za-z0-9]", "").toUpperCase(java.util.Locale.ROOT);
        if (pendingPair.length() != 8) pendingPair = "";
        loadComputer();
    }

    private void showAccessLogin(Uri url, String server, String team) {
        if (accessWeb != null) return;
        accessWeb = new WebView(this);
        accessWeb.getSettings().setJavaScriptEnabled(true);
        accessWeb.getSettings().setDomStorageEnabled(true);
        accessWeb.getSettings().setAllowFileAccess(false);
        accessWeb.getSettings().setAllowContentAccess(false);
        accessWeb.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !sameOrigin(req.getUrl(), server) && !sameOrigin(req.getUrl(), team);
            }

            @Override
            public void onPageFinished(WebView view, String completed) {
                Uri page = Uri.parse(completed);
                if (accessWeb != view || !sameOrigin(page, server) || !"/".equals(page.getPath())) return;
                view.evaluateJavascript("Boolean(document.getElementById('root'))", value -> {
                    if (accessWeb == view && "true".equals(value)) loadComputer();
                });
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if (accessWeb == view && req.isForMainFrame()) showOffline();
            }
        });
        root.addView(accessWeb, new android.widget.FrameLayout.LayoutParams(-1, -1));
        accessWeb.loadUrl(url.buildUpon().fragment(null).build().toString());
    }

    private void dismissAccessLogin() {
        if (accessWeb == null) return;
        root.removeView(accessWeb);
        accessWeb.destroy();
        accessWeb = null;
    }

    private void showOffline() {
        dismissAccessLogin();
        web.addJavascriptInterface(bridge, "ClipyAndroid");
        web.loadUrl(OFFLINE);
    }

    // ── reconhecimento de voz (chamadas) ──
    private void js(String code) { web.post(() -> web.evaluateJavascript(code, null)); }
    private void heard(String text, boolean fin) { js("window.__clipyHeard && window.__clipyHeard(" + JSONObject.quote(text) + "," + fin + ")"); }
    private void listenEnd(String why) { js("window.__clipyListenEnd && window.__clipyListenEnd(" + JSONObject.quote(why) + ")"); }

    private void startListening(String lang) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { listenEnd("unavailable"); return; }
        if (!has(Manifest.permission.RECORD_AUDIO)) { pendingListenLang = lang; requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC); return; }
        stopListening();
        recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle p) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onPartialResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty()) heard(r.get(0), false);
            }
            @Override public void onResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty()) heard(r.get(0), true);
                listenEnd("ok");
            }
            @Override public void onError(int e) {
                // 7 sem resultado · 6 silêncio · 8 ocupado · 9 sem permissão · 2/1 rede · 12/13 língua não suportada
                listenEnd(e == 9 ? "permission" : e == 8 ? "busy" : (e == 12 || e == 13) ? "unavailable" : "none");
            }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        recognizer.startListening(i);
    }

    private void stopListening() {
        if (recognizer != null) { try { recognizer.cancel(); recognizer.destroy(); } catch (Exception ignored) { } recognizer = null; }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        open(intent);
    }

    private android.widget.FrameLayout root;

    /** altura da barra de estado em px de CSS (dp), para a página a usar no topo */
    private volatile float insetTopDp = 0;

    private void applyInsets() {
        // A app ocupa o ecrã todo, também por baixo da barra de estado (transparente):
        // o topo fica para a página, que recebe a altura da barra em --sat e afasta
        // só o que tem de ficar visível. Em baixo (navegação e teclado) o espaço vai
        // no contentor, porque a WebView ignora o próprio padding.
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(Color.TRANSPARENT);
        }
        root.setOnApplyWindowInsetsListener((View v, WindowInsets in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                android.graphics.Insets cut = in.getInsets(WindowInsets.Type.displayCutout());
                v.setPadding(b.left, 0, b.right, b.bottom);
                insetTopDp = Math.max(b.top, cut.top) / getResources().getDisplayMetrics().density;
                pushInsets();
            }
            return in;
        });
    }

    private void pushInsets() {
        if (web == null) return;
        web.evaluateJavascript("document.documentElement.style.setProperty('--sat','" + insetTopDp + "px')", null);
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == FILES && pendingFiles != null) {
            pendingFiles.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            pendingFiles = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        boolean ok = res.length > 0;
        for (int r : res) if (r != PackageManager.PERMISSION_GRANTED) ok = false;
        if (req == WEBPERM && pendingWebPermission != null) {
            PermissionRequest p = pendingWebPermission;
            pendingWebPermission = null;
            if (ok) {
                ArrayList<String> g = new ArrayList<>();
                for (String r : p.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && has(Manifest.permission.RECORD_AUDIO)) g.add(r);
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && has(Manifest.permission.CAMERA)) g.add(r);
                }
                if (g.isEmpty()) p.deny(); else p.grant(g.toArray(new String[0]));
            } else p.deny();
        } else if (req == MIC && pendingListenLang != null) {
            String lang = pendingListenLang;
            pendingListenLang = null;
            if (ok) startListening(lang); else listenEnd("permission");
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (prefs.getString("accessTeam", "").isEmpty()) web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        dismissAccessLogin();
        stopListening();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (accessWeb != null) { showOffline(); return; }
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /** O que as páginas (ligar, sem ligação e a própria app) podem pedir. */
    private class Bridge {
        @JavascriptInterface public void connect(String url, String code) { runOnUiThread(() -> MainActivity.this.connect(url, code, null)); }
        @JavascriptInterface public void connectAccess(String url, String code, String team) { runOnUiThread(() -> MainActivity.this.connect(url, code, team)); }
        @JavascriptInterface public String server() { return prefs.getString("server", ""); }
        /** altura da barra de estado (px de CSS): a página desenha por baixo dela */
        @JavascriptInterface public float insetTop() { return insetTopDp; }
        @JavascriptInterface public void retry() { runOnUiThread(() -> open(null)); }
        @JavascriptInterface public void forget() {
            runOnUiThread(() -> { prefs.edit().remove("server").remove("accessTeam").apply(); pendingPair = ""; web.clearHistory(); loadComputer(); });
        }
        /** Começa a ouvir uma frase; o resultado volta por window.__clipyHeard e __clipyListenEnd. */
        @JavascriptInterface public void listen(String lang) { runOnUiThread(() -> startListening(lang)); }
        @JavascriptInterface public void cancel() { runOnUiThread(MainActivity.this::stopListening); }
    }
}
