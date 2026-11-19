package app.clipy.phone;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.util.Arrays;

/**
 * O Clipy no telemóvel: uma janela para a app do telemóvel que o teu computador serve
 * (na rede de casa ou no Tailscale). Lembra-se do computador; se ele não responder,
 * mostra uma página própria em vez do erro do browser e lê o QR do computador.
 */
public class MainActivity extends Activity {
    private static final String SETUP = "file:///android_asset/setup.html";
    private static final String OFFLINE = "file:///android_asset/offline.html";
    private static final int FILES = 7, WEBPERM = 10;

    private WebView web;
    private WebView localWeb;
    private WebView accessWeb;
    private String pendingPair = "";
    private SharedPreferences prefs;
    private ValueCallback<Uri[]> pendingFiles;
    private PermissionRequest pendingWebPermission;
    private WebView pendingWebView;
    private String pendingWebResource;
    private String pendingAndroidPermission;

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
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " ClipyAndroid/0.4");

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
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (localWeb == null && req.isForMainFrame() && sameOrigin(req.getUrl(), prefs.getString("server", ""))) showOffline();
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
                runOnUiThread(() -> {
                    if (!canCapture(web, req, PermissionRequest.RESOURCE_AUDIO_CAPTURE)) { req.deny(); return; }
                    // Uma origem recebida pelo QR não ganha automaticamente acesso ao microfone.
                    new AlertDialog.Builder(MainActivity.this)
                        .setMessage("Allow " + req.getOrigin().getHost() + " to use the microphone?")
                        .setPositiveButton("Allow", (dialog, which) -> requestCapture(web, req,
                            PermissionRequest.RESOURCE_AUDIO_CAPTURE, Manifest.permission.RECORD_AUDIO))
                        .setNegativeButton("Deny", (dialog, which) -> req.deny())
                        .setOnCancelListener(dialog -> req.deny())
                        .show();
                });
            }
        });

        open(state == null ? getIntent() : null);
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
        if (server == null) {
            showLocal(SETUP);
            return;
        }
        dismissLocal();
        web.loadUrl(server + "/" + (pendingPair.isEmpty() ? "" : "#pair=" + pendingPair));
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
        showLocal(OFFLINE);
    }

    private void showLocal(String page) {
        dismissLocal();
        web.stopLoading();
        WebView local = new WebView(this);
        localWeb = local;
        local.setBackgroundColor(Color.rgb(11, 10, 8));
        WebSettings settings = local.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        local.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) { return true; }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (req.isForMainFrame() && page.equals(url)) return null;
                if (!req.isForMainFrame() && SETUP.equals(page) &&
                        ("file:///android_asset/intro.js".equals(url) || "file:///android_asset/jsqr.js".equals(url))) return null;
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public void onPageFinished(WebView view, String url) { pushInsets(); }
        });
        local.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest req) {
                runOnUiThread(() -> requestCapture(local, req, PermissionRequest.RESOURCE_VIDEO_CAPTURE, Manifest.permission.CAMERA));
            }
        });
        // Só esta WebView tem ponte. Nunca renderiza páginas do computador ou de login.
        local.addJavascriptInterface(new LocalBridge(local), "ClipyAndroid");
        root.addView(local, new android.widget.FrameLayout.LayoutParams(-1, -1));
        local.loadUrl(page);
    }

    private void dismissLocal() {
        if (localWeb == null) return;
        WebView local = localWeb;
        localWeb = null;
        root.removeView(local);
        local.destroy();
    }

    private boolean canCapture(WebView view, PermissionRequest req, String resource) {
        if (!Arrays.asList(req.getResources()).contains(resource) || req.getOrigin() == null) return false;
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
            return view == localWeb && SETUP.equals(view.getUrl()) && "file".equals(req.getOrigin().getScheme());
        }
        String server = prefs.getString("server", "");
        String url = web.getUrl();
        return view == web && localWeb == null && accessWeb == null && url != null &&
            sameOrigin(req.getOrigin(), server) && sameOrigin(Uri.parse(url), server);
    }

    private void requestCapture(WebView view, PermissionRequest req, String resource, String permission) {
        if (!canCapture(view, req, resource) || pendingWebPermission != null) { req.deny(); return; }
        if (has(permission)) { req.grant(new String[] { resource }); return; }
        pendingWebPermission = req;
        pendingWebView = view;
        pendingWebResource = resource;
        pendingAndroidPermission = permission;
        requestPermissions(new String[] { permission }, WEBPERM);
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
        String script = "document.documentElement.style.setProperty('--sat','" + insetTopDp + "px')";
        web.evaluateJavascript(script, null);
        if (localWeb != null) localWeb.evaluateJavascript(script, null);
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
        super.onRequestPermissionsResult(req, perms, res);
        if (req != WEBPERM || pendingWebPermission == null) return;
        PermissionRequest request = pendingWebPermission;
        if (has(pendingAndroidPermission) && canCapture(pendingWebView, request, pendingWebResource)) {
            request.grant(new String[] { pendingWebResource });
        } else {
            request.deny();
        }
        pendingWebPermission = null;
        pendingWebView = null;
        pendingWebResource = null;
        pendingAndroidPermission = null;
    }

    @Override
    protected void onDestroy() {
        dismissAccessLogin();
        dismissLocal();
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (accessWeb != null) { showOffline(); return; }
        if (localWeb != null || !web.canGoBack()) { super.onBackPressed(); return; }
        web.goBack();
    }

    private class LocalBridge {
        private final WebView owner;

        LocalBridge(WebView owner) { this.owner = owner; }

        private void onLocal(Runnable action) {
            runOnUiThread(() -> { if (localWeb == owner) action.run(); });
        }

        @JavascriptInterface public void connect(String url, String code) { onLocal(() -> MainActivity.this.connect(url, code, null)); }
        @JavascriptInterface public void connectAccess(String url, String code, String team) { onLocal(() -> MainActivity.this.connect(url, code, team)); }
        @JavascriptInterface public String server() { return prefs.getString("server", ""); }
        @JavascriptInterface public void retry() { onLocal(MainActivity.this::loadComputer); }
        @JavascriptInterface public void forget() {
            onLocal(() -> { prefs.edit().remove("server").remove("accessTeam").apply(); pendingPair = ""; web.clearHistory(); loadComputer(); });
        }
    }
}
