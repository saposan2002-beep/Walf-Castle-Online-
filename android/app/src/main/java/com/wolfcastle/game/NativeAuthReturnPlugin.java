package com.wolfcastle.game;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "NativeAuthReturn")
public class NativeAuthReturnPlugin extends Plugin {

    private static final Pattern SESSION_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{24,128}$");
    private static final int POLL_INTERVAL_MS = 1000;
    private static final int MAX_POLL_DURATION_MS = 180_000;

    private final AtomicBoolean watching = new AtomicBoolean(false);
    private Thread watchThread;

    @PluginMethod
    public void startWatch(PluginCall call) {
        String serverUrl = call.getString("serverUrl", "");
        String session = call.getString("session", "");

        if (serverUrl == null) serverUrl = "";
        if (session == null) session = "";
        serverUrl = serverUrl.trim().replaceAll("/+$", "");
        session = session.trim();

        boolean validOrigin =
            serverUrl.startsWith("https://") ||
            serverUrl.startsWith("http://localhost") ||
            serverUrl.startsWith("http://10.0.2.2");
        if (!validOrigin || !SESSION_PATTERN.matcher(session).matches()) {
            call.resolve();
            return;
        }

        stopWatchInternal();
        watching.set(true);

        final String finalStatusUrl =
            serverUrl + "/api/apk-auth/poll-status?session=" + Uri.encode(session);
        final String finalSession = session;

        Thread thread = new Thread(() -> {
            long deadline = System.currentTimeMillis() + MAX_POLL_DURATION_MS;
            while (watching.get() && !Thread.currentThread().isInterrupted()) {
                if (System.currentTimeMillis() > deadline) {
                    break;
                }
                if (checkReady(finalStatusUrl)) {
                    if (watching.compareAndSet(true, false)) {
                        bringAppToForeground(finalSession);
                    }
                    break;
                }
                try {
                    Thread.sleep(POLL_INTERVAL_MS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
            watching.set(false);
        }, "WolfCastleAuthWatch");
        thread.setDaemon(true);
        watchThread = thread;
        thread.start();

        call.resolve();
    }

    @PluginMethod
    public void stopWatch(PluginCall call) {
        stopWatchInternal();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        stopWatchInternal();
        super.handleOnDestroy();
    }

    private synchronized void stopWatchInternal() {
        watching.set(false);
        if (watchThread != null) {
            watchThread.interrupt();
            watchThread = null;
        }
    }

    private boolean checkReady(String statusUrl) {
        HttpURLConnection conn = null;
        try {
            URL url = new URI(statusUrl).toURL();
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(4000);
            conn.setUseCaches(false);
            if (conn.getResponseCode() != 200) {
                return false;
            }
            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
            )) {
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
            }
            String body = sb.toString().replace(" ", "");
            return body.contains("\"ready\":true");
        } catch (Exception ignored) {
            return false;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private void bringAppToForeground(String session) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(activity, MainActivity.class);
                intent.setAction(Intent.ACTION_VIEW);
                intent.setData(
                    Uri.parse(
                        "com.wolfcastle.game://auth?provider=google&session=" + Uri.encode(session)
                    )
                );
                intent.addFlags(
                    Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP
                );
                activity.startActivity(intent);
            } catch (Exception ignored) {
                // Fallback to user returning manually or 302 redirect
            }
        });
    }
}
