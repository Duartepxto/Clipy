package app.clipy.phone;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffColorFilter;
import android.graphics.drawable.Icon;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.webkit.CookieManager;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Mantém um fio aberto com o teu computador com a app fechada: mostra no ecrã bloqueado quem está a
 * trabalhar (com o Clipy a mexer-se) e entrega os avisos. Só corre se ligares os avisos nas definições.
 */
public class LiveService extends Service {
    static final int LIVE_ID = 1;
    static final String WORKING = "working", QUIET = "quiet", NEEDS = "needs", NEWS = "news";
    /** a app está à frente: os avisos já se veem lá dentro */
    static volatile boolean appVisible;

    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean stopped;
    private volatile Thread reader;
    private volatile HttpURLConnection connection;
    private volatile int tries;
    private JSONArray working = new JSONArray();
    private boolean reachable;
    private volatile boolean waiting;
    private ConnectivityManager.NetworkCallback network;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("clipy", MODE_PRIVATE); }
    static boolean enabled(Context c) { return prefs(c).getBoolean("alerts", false); }

    static void start(Context c) {
        if (!enabled(c)) return;
        try { c.startForegroundService(new Intent(c, LiveService.class)); } catch (RuntimeException ignored) { /* o sistema não deixou agora: volta a tentar quando a app abrir */ }
    }
    static void stop(Context c) { c.stopService(new Intent(c, LiveService.class)); }

    @Override
    public void onCreate() {
        super.onCreate();
        channels(this);
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        network = new ConnectivityManager.NetworkCallback() {
            // rede nova (chegaste a casa, saiu do modo avião): não espera pela próxima tentativa
            @Override public void onAvailable(Network n) { tries = 0; Thread t = reader; if (t != null && connection == null) t.interrupt(); }
            @Override public void onLost(Network n) { HttpURLConnection c = connection; if (c != null) new Thread(c::disconnect).start(); }
        };
        cm.registerDefaultNetworkCallback(network);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        foreground();
        if (!enabled(this)) { stopSelf(); return START_NOT_STICKY; }
        if (reader == null) { reader = new Thread(this::run, "clipy-live"); reader.start(); }
        return START_STICKY;
    }

    private void foreground() {
        if (Build.VERSION.SDK_INT >= 29) startForeground(LIVE_ID, status(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        else startForeground(LIVE_ID, status());
    }

    @Override
    public void onDestroy() {
        stopped = true;
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
        Thread t = reader;
        if (t != null) t.interrupt();
        HttpURLConnection c = connection;
        if (c != null) new Thread(c::disconnect).start();
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    // ── ligação ──
    private void run() {
        while (!stopped) {
            boolean gone = false;
            try { gone = listen(); } catch (Exception ignored) { /* sem rede ou computador desligado */ }
            connection = null;
            if (stopped) return;
            if (gone) {
                // este telemóvel foi desligado no computador
                prefs(this).edit().putBoolean("alerts", false).remove("token").apply();
                main.post(this::stopSelf);
                return;
            }
            // uma falha curta não mexe na notificação
            if (!waiting) { waiting = true; main.postDelayed(lost, 45_000); }
            long wait = Math.min(5 * 60_000L, 2000L << Math.min(8, tries++));
            try { Thread.sleep(wait); } catch (InterruptedException ignored) { /* rede nova */ }
        }
    }
    private final Runnable lost = () -> { if (reachable) { reachable = false; working = new JSONArray(); } show(); };

    static HttpURLConnection request(Context c, String path) throws Exception {
        SharedPreferences p = prefs(c);
        String server = p.getString("server", ""), token = p.getString("token", "");
        HttpURLConnection h = (HttpURLConnection) new URL(server + path).openConnection();
        h.setInstanceFollowRedirects(false);
        h.setConnectTimeout(12_000);
        h.setRequestProperty("X-Clipy", "1");
        if (!token.isEmpty() && !"cookie".equals(token)) h.setRequestProperty("Authorization", "Bearer " + token);
        else {
            String cookies = CookieManager.getInstance().getCookie(server);
            if (cookies != null) h.setRequestProperty("Cookie", cookies);
        }
        return h;
    }

    /** Lê até a ligação cair. Devolve true se o computador já não reconhece este telemóvel. */
    private boolean listen() throws Exception {
        long since = prefs(this).getLong("since", 0);
        HttpURLConnection h = request(this, "/p/live?since=" + since);
        connection = h;
        h.setReadTimeout(70_000); // o computador dá sinal de 25 em 25 segundos
        h.setRequestProperty("Accept", "text/event-stream");
        int code = h.getResponseCode();
        if (code == 401) return true;
        if (code != 200) { h.disconnect(); return false; }
        tries = 0;
        waiting = false;
        main.removeCallbacks(lost);
        try (BufferedReader in = new BufferedReader(new InputStreamReader(h.getInputStream(), StandardCharsets.UTF_8))) {
            for (String line; !stopped && (line = in.readLine()) != null; ) {
                if (!line.startsWith("data: ") || line.length() > 200_000) continue;
                JSONObject m = new JSONObject(line.substring(6));
                main.post(() -> receive(m));
            }
        }
        return false;
    }

    private void receive(JSONObject m) {
        if (stopped) return;
        switch (m.optString("t")) {
            case "state":
                reachable = true;
                working = m.optJSONArray("working") == null ? new JSONArray() : m.optJSONArray("working");
                if (m.has("seq") && prefs(this).getLong("since", 0) == 0) prefs(this).edit().putLong("since", m.optLong("seq")).apply();
                show();
                break;
            case "alert": alert(m); break;
            case "clear": getSystemService(NotificationManager.class).cancel(m.optString("tag"), 2); break;
            default:
        }
    }

    // ── notificações ──
    static void channels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        // importância normal mas sem som: as silenciosas não aparecem no ecrã bloqueado de muitos telemóveis
        NotificationChannel w = new NotificationChannel(WORKING, "Agents working", NotificationManager.IMPORTANCE_DEFAULT);
        w.setDescription("Shows who is working right now.");
        w.setSound(null, null); w.enableVibration(false); w.setShowBadge(false);
        w.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel q = new NotificationChannel(QUIET, "Connected to your computer", NotificationManager.IMPORTANCE_MIN);
        q.setDescription("Android asks for this while Clipy waits for news."); q.setShowBadge(false);
        NotificationChannel n = new NotificationChannel(NEEDS, "Needs you", NotificationManager.IMPORTANCE_HIGH);
        n.setDescription("An agent needs your permission or an answer.");
        NotificationChannel d = new NotificationChannel(NEWS, "Finished work", NotificationManager.IMPORTANCE_DEFAULT);
        d.setDescription("Work that is done, stopped, or has news.");
        nm.createNotificationChannels(java.util.Arrays.asList(n, w, d, q));
    }

    private void show() { if (!stopped) getSystemService(NotificationManager.class).notify(LIVE_ID, status()); }

    private PendingIntent tap(String url, int code) {
        Intent i = new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (url != null) i.putExtra("open", url);
        return PendingIntent.getActivity(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification status() {
        int n = working.length();
        Notification.Builder b = new Notification.Builder(this, n > 0 ? WORKING : QUIET)
            .setSmallIcon(R.drawable.ic_stat_clipy).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false)
            .setCategory(Notification.CATEGORY_PROGRESS).setContentIntent(tap(null, 0)).setColor(0xFFFFB04D)
            .setGroup("live").setGroupSummary(true); // resumo de um grupo só seu: o Android não a empilha com os avisos, que esconderia a animação
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        if (n == 0) return b.setContentTitle(reachable ? "Everyone is resting" : "Waiting for your computer").build();

        int asking = 0;
        long first = Long.MAX_VALUE;
        StringBuilder names = new StringBuilder();
        for (int i = 0; i < n; i++) {
            JSONObject a = working.optJSONObject(i);
            if (a == null) continue;
            if (a.optBoolean("asking")) asking++;
            first = Math.min(first, a.optLong("since", System.currentTimeMillis()));
            if (i < 4) names.append(i == 0 ? "" : i == n - 1 ? " and " : ", ").append(a.optString("name"));
        }
        if (n > 4) names.append(" and ").append(n - 4).append(" more");
        String title = asking == n ? (n == 1 ? working.optJSONObject(0).optString("name") + " needs you" : n + " agents need you") : n == 1 ? working.optJSONObject(0).optString("name") + " is working" : n + " agents working";
        String line = asking == n ? "Tap to answer" : asking > 0 ? (asking == 1 ? "One needs your answer" : asking + " need your answer")
            : n == 1 && !working.optJSONObject(0).optString("label").isEmpty() ? working.optJSONObject(0).optString("label") : n == 1 ? "Tap to follow along" : names.toString();
        long base = SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - first);

        RemoteViews small = views(R.layout.live_small, title, line, base), big = views(R.layout.live_big, title, line, base);
        big.removeAllViews(R.id.rows);
        for (int i = 0; i < Math.min(4, n); i++) {
            JSONObject a = working.optJSONObject(i);
            if (a == null) continue;
            RemoteViews r = new RemoteViews(getPackageName(), R.layout.live_row);
            r.setImageViewBitmap(R.id.face, face(a.optString("shape"), a.optString("color"), 72, false));
            r.setTextViewText(R.id.name, a.optString("name"));
            r.setTextViewText(R.id.label, a.optBoolean("asking") ? "needs your answer" : a.optString("label").isEmpty() ? "working" : a.optString("label"));
            big.addView(R.id.rows, r);
        }
        // num ecrã bloqueado que esconda conteúdo vê-se só quantos são
        Notification open = new Notification.Builder(this, WORKING).setSmallIcon(R.drawable.ic_stat_clipy).setColor(0xFFFFB04D)
            .setStyle(new Notification.DecoratedCustomViewStyle()).setCustomContentView(views(R.layout.live_small, asking == n ? "Someone needs you" : n == 1 ? "1 agent working" : title, "", base)).build();
        return b.setContentTitle(title).setContentText(line).setStyle(new Notification.DecoratedCustomViewStyle())
            .setCustomContentView(small).setCustomBigContentView(big).setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(open).build();
    }

    private RemoteViews views(int layout, String title, String line, long base) {
        RemoteViews v = new RemoteViews(getPackageName(), layout);
        v.setTextViewText(R.id.title, title);
        v.setTextViewText(R.id.line, line);
        v.setViewVisibility(R.id.line, line.isEmpty() ? View.GONE : View.VISIBLE);
        v.setChronometer(R.id.time, base, null, true);
        return v;
    }

    /** A cara do agente, pintada com a cor dele; `tile` põe-na num fundo escuro redondo. */
    private Bitmap face(String shape, String color, int size, boolean tile) {
        int id;
        switch (shape) {
            case "laptop": id = R.drawable.face_laptop; break;
            case "braces": id = R.drawable.face_braces; break;
            case "lens": id = R.drawable.face_lens; break;
            case "globe": id = R.drawable.face_globe; break;
            case "book": id = R.drawable.face_book; break;
            case "doc": id = R.drawable.face_doc; break;
            case "mail": id = R.drawable.face_mail; break;
            default: id = R.drawable.face_clip;
        }
        int tint = Color.WHITE;
        try { tint = Color.parseColor(color); } catch (RuntimeException ignored) { /* cor que não conhece */ }
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inScaled = false;
        Bitmap src = BitmapFactory.decodeResource(getResources(), id, o), out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(out);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        p.setColor(0xFF12100D);
        c.drawCircle(size / 2f, size / 2f, size / 2f, p);
        p.setColor(Color.WHITE);
        p.setColorFilter(new PorterDuffColorFilter(tint, PorterDuff.Mode.MULTIPLY));
        float k = size * (tile ? 1.15f : 1.25f) / src.getWidth(), at = (size - src.getWidth() * k) / 2f;
        c.translate(at, at);
        c.scale(k, k);
        c.drawBitmap(src, 0, 0, p);
        return out;
    }

    private void alert(JSONObject m) {
        long seq = m.optLong("seq");
        SharedPreferences p = prefs(this);
        if (seq <= p.getLong("since", 0)) return;
        p.edit().putLong("since", seq).apply();
        if (appVisible) return;
        String tag = m.optString("tag", "clipy"), title = m.optString("title", "Clipy"), body = m.optString("body");
        boolean urgent = m.optBoolean("urgent");
        int code = tag.hashCode();
        Notification.Builder b = new Notification.Builder(this, urgent ? NEEDS : NEWS)
            .setSmallIcon(R.drawable.ic_stat_clipy).setContentTitle(title).setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setAutoCancel(true).setColor(0xFFFFB04D)
            .setCategory(urgent ? Notification.CATEGORY_MESSAGE : Notification.CATEGORY_STATUS)
            .setGroup(urgent ? tag : "news").setGroupSummary(urgent)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(tap(m.optString("url"), code))
            .setPublicVersion(new Notification.Builder(this, urgent ? NEEDS : NEWS).setSmallIcon(R.drawable.ic_stat_clipy).setColor(0xFFFFB04D).setContentTitle(title).build());
        if (m.has("shape")) b.setLargeIcon(face(m.optString("shape"), m.optString("color"), 192, true));
        String reply = m.optString("reply");
        if (!reply.isEmpty()) {
            if (m.optBoolean("allow")) b.addAction(action("Allow", "allow", reply, tag, title, code));
            b.addAction(action("Deny", "deny", reply, tag, title, code));
        }
        getSystemService(NotificationManager.class).notify(tag, 2, b.build());
    }

    private Notification.Action action(String label, String decision, String reply, String tag, String title, int code) {
        Intent i = new Intent(this, ReplyReceiver.class).setAction(decision).putExtra("reply", reply).putExtra("tag", tag).putExtra("title", title);
        PendingIntent pi = PendingIntent.getBroadcast(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Action.Builder a = new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_stat_clipy), label, pi);
        // dizer que sim com o telemóvel bloqueado pede primeiro para o desbloquear
        if (Build.VERSION.SDK_INT >= 31 && "allow".equals(decision)) a.setAuthenticationRequired(true);
        return a.build();
    }

    static boolean canNotify(Context c) {
        return (Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
            && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
}
