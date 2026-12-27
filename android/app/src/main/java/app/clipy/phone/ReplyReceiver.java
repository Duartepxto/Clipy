package app.clipy.phone;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.Scanner;

/** Allow/Deny tocado no aviso, e o telemóvel que acabou de ligar. Um toque nunca se perde calado. */
public class ReplyReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String what = String.valueOf(intent.getAction());
        if (Intent.ACTION_BOOT_COMPLETED.equals(what) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(what)) { LiveService.start(context); return; }
        if (!"allow".equals(what) && !"deny".equals(what)) return;
        String tag = intent.getStringExtra("tag"), title = intent.getStringExtra("title"), reply = intent.getStringExtra("reply");
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        nm.cancel(tag, 2);
        PendingResult pending = goAsync();
        new Thread(() -> {
            String problem = "Could not reach your computer. Open Clipy to answer.";
            try {
                HttpURLConnection h = LiveService.request(context, "/p/alert");
                h.setReadTimeout(8000);
                h.setConnectTimeout(6000);
                h.setRequestMethod("POST");
                h.setDoOutput(true);
                h.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = h.getOutputStream()) { out.write(new JSONObject().put("reply", reply).put("decision", what).toString().getBytes(StandardCharsets.UTF_8)); }
                int code = h.getResponseCode();
                if (code == 200) {
                    try (InputStream in = h.getInputStream(); Scanner s = new Scanner(in, "UTF-8").useDelimiter("\\A")) {
                        problem = new JSONObject(s.hasNext() ? s.next() : "{}").optBoolean("done") ? null : "This was already answered.";
                    }
                } else if (code == 410) problem = "This alert is too old to answer. Open Clipy to see it.";
                h.disconnect();
            } catch (Exception ignored) { /* fica a frase de cima */ }
            if (problem != null) {
                LiveService.channels(context);
                nm.notify(tag, 2, new Notification.Builder(context, LiveService.NEWS).setSmallIcon(R.drawable.ic_stat_clipy)
                    .setContentTitle(title).setContentText(problem).setAutoCancel(true).build());
            }
            pending.finish();
        }).start();
    }
}
