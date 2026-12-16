package de.nexuspanel.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Periodischer Hintergrund-Job (Android JobScheduler), der alle gespeicherten
 * NexusPanel-Server auf Abstuerze, Fehler und Erreichbarkeit ueberwacht.
 */
public class ServerMonitorJobService extends JobService {
    private static final int JOB_ID = 4201;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    public static void reschedule(Context ctx) {
        JobScheduler scheduler = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler == null) return;

        NotificationSettings settings = new NotificationSettings(ctx);
        if (!settings.isEnabled()) {
            scheduler.cancel(JOB_ID);
            return;
        }

        long intervalMs = settings.getIntervalMinutes() * 60_000L;
        ComponentName cn = new ComponentName(ctx, ServerMonitorJobService.class);
        JobInfo info = new JobInfo.Builder(JOB_ID, cn)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(intervalMs)
                .setPersisted(true)
                .build();
        scheduler.schedule(info);
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        executor.execute(() -> {
            try {
                checkAllProfiles(getApplicationContext());
            } catch (Exception ignored) {
                // Niemals im Hintergrund abstuerzen
            } finally {
                jobFinished(params, false);
            }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    public static void checkAllProfiles(Context ctx) {
        NotificationSettings settings = new NotificationSettings(ctx);
        if (!settings.isEnabled()) return;

        ProfileStore store = new ProfileStore(ctx);
        List<ProfileStore.ServerProfile> profiles = store.loadAll();
        for (ProfileStore.ServerProfile p : profiles) {
            checkSingleProfile(ctx, p, settings);
        }
    }

    private static void checkSingleProfile(Context ctx, ProfileStore.ServerProfile profile, NotificationSettings settings) {
        if (profile.url == null || profile.url.isEmpty()) return;
        String label = profile.name.isEmpty() ? profile.url : profile.name;

        // 1. Erreichbarkeit pruefen (/core/v1/info oder /healthz)
        HttpResult ping = httpGet(profile.url + "/core/v1/info", null, null);
        if (ping.code <= 0) {
            ping = httpGet(profile.url + "/healthz", null, null);
        }

        if (ping.code <= 0) {
            if (settings.isNotifyOnPanelDown() && !settings.wasPanelDown(profile.id)) {
                settings.setPanelDown(profile.id, true);
                NotificationHelper.notify(
                        ctx,
                        profile.id,
                        "Panel nicht erreichbar: " + label,
                        "Verbindung zu " + profile.url + " fehlgeschlagen.",
                        true
                );
            }
            return;
        } else if (settings.wasPanelDown(profile.id)) {
            settings.setPanelDown(profile.id, false);
            if (settings.isNotifyOnOnline()) {
                NotificationHelper.notify(
                        ctx,
                        profile.id,
                        "Panel wieder erreichbar: " + label,
                        profile.url + " antwortet wieder.",
                        false
                );
            }
        }

        // 2. Authentifizierung: erst WebView-Cookie versuchen, sonst Login mit gespeichertem Passwort
        String cookie = null;
        try {
            cookie = CookieManager.getInstance().getCookie(profile.url);
        } catch (Exception ignored) {}
        String bearer = null;

        HttpResult serversRes = httpGet(profile.url + "/api/v1/servers", cookie, bearer);
        if (serversRes.code == 401 && !profile.username.isEmpty() && !profile.password.isEmpty()) {
            AuthSession auth = login(profile.url, profile.username, profile.password);
            if (auth != null) {
                cookie = auth.cookie;
                bearer = auth.token;
                serversRes = httpGet(profile.url + "/api/v1/servers", cookie, bearer);
            }
        }

        // 3. Server-Status auswerten
        if (serversRes.code == 200 && serversRes.body != null) {
            try {
                JSONObject root = new JSONObject(serversRes.body);
                JSONArray arr = root.optJSONArray("servers");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject s = arr.getJSONObject(i);
                        String sid = s.optString("id", s.optString("short_id", ""));
                        if (sid.isEmpty()) continue;
                        String sname = s.optString("name", sid);
                        String status = s.optString("status", "").toLowerCase();
                        String prev = settings.getLastServerStatus(profile.id, sid);
                        settings.setLastServerStatus(profile.id, sid, status);

                        if (prev == null || prev.equals(status)) continue;

                        boolean isCrash = status.equals("crashed") || status.equals("error") || status.equals("install_failed");
                        if (isCrash && settings.isNotifyOnCrash()) {
                            NotificationHelper.notify(
                                    ctx,
                                    profile.id,
                                    "Absturz / Fehler: " + sname,
                                    label + " – Server meldet Status „" + status + "“.",
                                    true
                            );
                        } else if (status.equals("offline") && prev.equals("running") && settings.isNotifyOnOffline()) {
                            NotificationHelper.notify(
                                    ctx,
                                    profile.id,
                                    "Server offline: " + sname,
                                    label + " – " + sname + " wurde gestoppt oder ist offline.",
                                    false
                            );
                        } else if (status.equals("running") && settings.isNotifyOnOnline()) {
                            NotificationHelper.notify(
                                    ctx,
                                    profile.id,
                                    "Server online: " + sname,
                                    label + " – " + sname + " läuft wieder.",
                                    false
                            );
                        }
                    }
                }
            } catch (Exception ignored) {}
        }

        // 4. Panel-Benachrichtigungen (/api/v1/notifications) pruefen (fuer Panel-Instanzen mit Event-Feed)
        if (settings.isNotifyOnCrash()) {
            HttpResult notifRes = httpGet(profile.url + "/api/v1/notifications", cookie, bearer);
            if (notifRes.code == 200 && notifRes.body != null) {
                try {
                    JSONObject root = new JSONObject(notifRes.body);
                    JSONArray items = root.optJSONArray("items");
                    if (items != null && items.length() > 0) {
                        long lastSeen = settings.getLastNotifId(profile.id);
                        long maxId = lastSeen;
                        for (int i = 0; i < items.length(); i++) {
                            JSONObject item = items.getJSONObject(i);
                            long id = item.optLong("id", 0L);
                            if (id > maxId) maxId = id;
                            if (lastSeen > 0 && id > lastSeen) {
                                String sev = item.optString("severity", "info");
                                if ("error".equalsIgnoreCase(sev) || "warn".equalsIgnoreCase(sev)) {
                                    String sname = item.optString("serverName", label);
                                    String summary = item.optString("summary", "Fehler im Panel gemeldet");
                                    NotificationHelper.notify(
                                            ctx,
                                            profile.id,
                                            ("error".equalsIgnoreCase(sev) ? "Fehler: " : "Warnung: ") + sname,
                                            summary,
                                            "error".equalsIgnoreCase(sev)
                                    );
                                }
                            }
                        }
                        if (maxId > lastSeen) {
                            settings.setLastNotifId(profile.id, maxId);
                        }
                    }
                } catch (Exception ignored) {}
            }
        }
    }

    private static final class AuthSession {
        final String cookie;
        final String token;
        AuthSession(String cookie, String token) {
            this.cookie = cookie;
            this.token = token;
        }
    }

    private static AuthSession login(String baseUrl, String username, String password) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(baseUrl + "/api/v1/auth/login");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");

            JSONObject payload = new JSONObject();
            payload.put("username", username);
            payload.put("password", password);
            byte[] data = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(data);
            }

            int code = conn.getResponseCode();
            if (code != 200) return null;

            String body = readStream(conn.getInputStream());
            String token = null;
            if (body != null) {
                JSONObject res = new JSONObject(body);
                token = res.optString("accessToken", res.optString("token", null));
            }
            List<String> setCookies = conn.getHeaderFields().get("Set-Cookie");
            StringBuilder cookieBuf = new StringBuilder();
            if (setCookies != null) {
                for (String c : setCookies) {
                    String pair = c.split(";", 2)[0];
                    if (cookieBuf.length() > 0) cookieBuf.append("; ");
                    cookieBuf.append(pair);
                }
            }
            return new AuthSession(cookieBuf.length() > 0 ? cookieBuf.toString() : null, token);
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static final class HttpResult {
        final int code;
        final String body;
        HttpResult(int code, String body) {
            this.code = code;
            this.body = body;
        }
    }

    private static HttpResult httpGet(String urlStr, String cookie, String bearer) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            if (cookie != null && !cookie.isEmpty()) {
                conn.setRequestProperty("Cookie", cookie);
            }
            if (bearer != null && !bearer.isEmpty()) {
                conn.setRequestProperty("Authorization", "Bearer " + bearer);
            }
            int code = conn.getResponseCode();
            String body = (code >= 200 && code < 300) ? readStream(conn.getInputStream()) : null;
            return new HttpResult(code, body);
        } catch (Exception e) {
            return new HttpResult(-1, null);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String readStream(InputStream is) {
        if (is == null) return null;
        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            return sb.toString();
        } catch (Exception e) {
            return null;
        }
    }
}
