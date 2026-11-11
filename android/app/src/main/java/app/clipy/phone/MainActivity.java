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

/**
 * O Clipy no telemóvel: uma janela para a app do telemóvel que o teu computador serve
 * (na rede de casa ou no Tailscale). Lembra-se do computador; se ele não responder,
 * mostra uma página própria em vez do erro do browser.
 */
public class MainActivity extends Activity {
    private static final String SETUP = "file:///android_asset/setup.html";
    private static final String OFFLINE = "file:///android_asset/offline.html";
    private static final int FILES = 7, MIC = 8;

    private WebView web;
    private SharedPreferences prefs;
    private ValueCallback<Uri[]> pendingFiles;
    private PermissionRequest pendingPermission;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("clipy", MODE_PRIVATE);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(11, 10, 8));
        setContentView(web);
        applyInsets();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setUserAgentString(s.getUserAgentString() + " ClipyAndroid/0.3");
        web.addJavascriptInterface(new Bridge(), "ClipyAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                String server = prefs.getString("server", null);
                // links para fora do computador abrem no browser do telemóvel
                if (server != null && u.getScheme() != null && u.getScheme().startsWith("http") && !u.toString().startsWith(server)) {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                    return true;
                }
                return false;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame() && !req.getUrl().toString().startsWith("file:")) view.loadUrl(OFFLINE);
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
                // só o microfone (ditado), e só do computador emparelhado
                runOnUiThread(() -> {
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        req.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                    } else {
                        pendingPermission = req;
                        requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC);
                    }
                });
            }
        });

        if (state != null) web.restoreState(state);
        else open(getIntent());
    }

    /** Abre o que o link pede (clipy://pair), o computador guardado, ou o ecrã de ligar. */
    private void open(Intent intent) {
        Uri data = intent != null ? intent.getData() : null;
        if (data != null && "clipy".equals(data.getScheme())) {
            String u = data.getQueryParameter("u"), c = data.getQueryParameter("c");
            if (u != null && c != null) { connect(u, c); return; }
        }
        String server = prefs.getString("server", null);
        web.loadUrl(server != null ? server + "/" : SETUP);
    }

    private void connect(String url, String code) {
        String u = url.trim();
        if (!u.startsWith("http")) u = "http://" + u;
        if (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        if (!u.matches("^https?://[^/]+:\\d+$") && !u.matches("^https?://[^/:]+\\.[^/:]+$")) u = u + ":8878";
        prefs.edit().putString("server", u).apply();
        String c = code == null ? "" : code.replaceAll("[^A-Za-z0-9]", "").toUpperCase();
        web.loadUrl(u + "/" + (c.isEmpty() ? "" : "#pair=" + c));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        open(intent);
    }

    private void applyInsets() {
        // o conteúdo não fica por baixo da barra de estado nem da de navegação
        web.setOnApplyWindowInsetsListener((View v, WindowInsets in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                v.setPadding(b.left, b.top, b.right, b.bottom);
            }
            return in;
        });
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
        if (req == MIC && pendingPermission != null) {
            if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) pendingPermission.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
            else pendingPermission.deny();
            pendingPermission = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /** O que as páginas (ligar, sem ligação e a própria app) podem pedir. */
    private class Bridge {
        @JavascriptInterface public void connect(String url, String code) { runOnUiThread(() -> MainActivity.this.connect(url, code)); }
        @JavascriptInterface public String server() { return prefs.getString("server", ""); }
        @JavascriptInterface public void retry() { runOnUiThread(() -> open(null)); }
        @JavascriptInterface public void forget() {
            runOnUiThread(() -> { prefs.edit().remove("server").apply(); web.clearHistory(); web.loadUrl(SETUP); });
        }
    }
}
