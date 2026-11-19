package app.clipy.phone;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.webkit.WebView;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

public final class BridgeIsolationTest extends Instrumentation {
    private static final String LOCAL_ORIGIN = "file:///android_asset/";
    private static final String BRIDGE_TYPE = "typeof window.ClipyAndroid";

    @Override
    public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override
    public void onStart() {
        Bundle result = new Bundle();
        try {
            verifyDeepLink(null);
            verifyDeepLink("https://invalid.example");
            result.putString("stream", "\nBridge isolation passed before and after offline recovery with absent and invalid Access team.\n");
            finish(Activity.RESULT_OK, result);
        } catch (Exception | AssertionError error) {
            result.putString("stream", "\nBridge isolation failed: " + error + "\n");
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void verifyDeepLink(String team) throws Exception {
        getTargetContext().getSharedPreferences("clipy", 0).edit().clear().commit();
        Activity activity = null;
        int port;
        String origin;
        try {
            try (TestPage first = new TestPage(0, "first")) {
                port = first.port();
                origin = "http://127.0.0.1:" + port + "/";
                Uri.Builder link = Uri.parse("clipy://pair").buildUpon()
                    .appendQueryParameter("u", origin).appendQueryParameter("c", "ABCDEFGH");
                if (team != null) link.appendQueryParameter("a", team);
                Intent intent = new Intent(Intent.ACTION_VIEW, link.build())
                    .setClass(getTargetContext(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity = startActivitySync(intent);
                awaitValue(activity, origin, "document.body.id", "first");
                assertNoBridge(activity, origin);
            }

            navigate(activity, origin, "location.reload();");
            awaitValue(activity, LOCAL_ORIGIN + "offline.html", BRIDGE_TYPE, "object");
            try (TestPage recovered = new TestPage(port, "recovered")) {
                navigate(activity, LOCAL_ORIGIN + "offline.html", "ClipyAndroid.retry();");
                awaitValue(activity, origin, "document.body.id", "recovered");
                assertNoBridge(activity, origin);
            }
            runOnMainSync(activity::finish);
            waitForIdleSync();
            activity = startActivitySync(new Intent(Intent.ACTION_MAIN)
                .setClass(getTargetContext(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            awaitValue(activity, LOCAL_ORIGIN + "offline.html", BRIDGE_TYPE, "object");
            navigate(activity, LOCAL_ORIGIN + "offline.html", "ClipyAndroid.forget();");
            awaitValue(activity, LOCAL_ORIGIN + "setup.html", BRIDGE_TYPE, "object");
            awaitValue(activity, LOCAL_ORIGIN + "setup.html", "typeof jsQR", "function");
        } finally {
            if (activity != null) runOnMainSync(activity::finish);
            waitForIdleSync();
        }
    }

    private void assertNoBridge(Activity activity, String origin) throws Exception {
        String type = evaluate(activity, origin, BRIDGE_TYPE);
        if (!"\"undefined\"".equals(type)) throw new AssertionError("Network document has bridge: " + type);
        awaitValue(activity, origin, "document.body.dataset.firstBridge", "undefined");
        awaitValue(activity, origin, "document.body.dataset.frameBridge", "undefined");
    }

    private void awaitValue(Activity activity, String prefix, String expression, String expected) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 25_000;
        String result;
        do {
            result = evaluate(activity, prefix, expression);
            if (("\"" + expected + "\"").equals(result)) return;
            SystemClock.sleep(150);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError(prefix + " " + expression + " returned " + result + ", expected " + expected);
    }

    private void navigate(Activity activity, String prefix, String expression) {
        // A navigation may destroy its originating WebView before a result callback runs.
        runOnMainSync(() -> {
            ViewGroup content = activity.findViewById(android.R.id.content);
            ViewGroup views = (ViewGroup) content.getChildAt(0);
            WebView view = (WebView) views.getChildAt(views.getChildCount() - 1);
            if (view.getUrl() == null || !view.getUrl().startsWith(prefix)) throw new AssertionError("Unexpected navigation origin");
            view.evaluateJavascript(expression, null);
        });
    }

    private String evaluate(Activity activity, String prefix, String expression) throws Exception {
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch finished = new CountDownLatch(1);
        runOnMainSync(() -> {
            ViewGroup content = activity.findViewById(android.R.id.content);
            ViewGroup views = (ViewGroup) content.getChildAt(0);
            WebView view = (WebView) views.getChildAt(views.getChildCount() - 1);
            String url = view.getUrl();
            if (url == null || !url.startsWith(prefix)) { finished.countDown(); return; }
            view.evaluateJavascript(expression, value -> { result.set(value); finished.countDown(); });
        });
        if (!finished.await(8, TimeUnit.SECONDS)) throw new AssertionError("No response from WebView");
        return result.get();
    }

    private static final class TestPage implements AutoCloseable {
        private final ServerSocket listener;

        TestPage(int port, String marker) throws IOException {
            listener = new ServerSocket();
            listener.setReuseAddress(true);
            listener.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port));
            Thread thread = new Thread(() -> serve(marker), "clipy-webview-test");
            thread.setDaemon(true);
            thread.start();
        }

        int port() { return listener.getLocalPort(); }

        private void serve(String marker) {
            while (!listener.isClosed()) {
                try (Socket socket = listener.accept()) {
                    socket.setSoTimeout(2000);
                    BufferedReader request = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
                    String line = request.readLine();
                    if (line == null) continue;
                    boolean frame = line.startsWith("GET /frame ");
                    while ((line = request.readLine()) != null && !line.isEmpty()) { }
                    String html = frame
                        ? "<!doctype html><script>parent.postMessage(typeof window.ClipyAndroid, location.origin)</script>"
                        : "<!doctype html><body id='" + marker + "'><script>document.body.dataset.firstBridge = typeof window.ClipyAndroid; addEventListener('message', e => document.body.dataset.frameBridge = e.data)</script><iframe src='/frame'></iframe>";
                    byte[] body = html.getBytes(StandardCharsets.UTF_8);
                    String headers = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: " + body.length + "\r\n\r\n";
                    socket.getOutputStream().write(headers.getBytes(StandardCharsets.US_ASCII));
                    socket.getOutputStream().write(body);
                } catch (IOException ignored) { }
            }
        }

        @Override public void close() throws IOException { listener.close(); }
    }
}
