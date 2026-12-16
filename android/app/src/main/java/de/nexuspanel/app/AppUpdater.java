package de.nexuspanel.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * In-App-Updater ueber GitHub Releases (BroGamerYT/nxpanel):
 * - Prueft automatisch oder manuell auf neuere Releases mit NexusPanel-android.apk.
 * - Laedt die APK direkt herunter und startet den Android-Paketinstaller.
 */
public final class AppUpdater {
    private static final String RELEASES_API = "https://api.github.com/repos/BroGamerYT/nxpanel/releases?per_page=10";
    private static final String APK_ASSET_NAME = "NexusPanel-android.apk";

    private AppUpdater() {}

    public static String getCurrentVersion(Activity activity) {
        try {
            PackageInfo pi = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return pi.versionName != null ? pi.versionName : "0.0.0";
        } catch (Exception e) {
            return "0.0.0";
        }
    }

    public static void checkForUpdate(Activity activity, boolean silent) {
        String current = getCurrentVersion(activity);
        new Thread(() -> {
            ReleaseInfo latest = fetchLatestApkRelease();
            activity.runOnUiThread(() -> {
                if (activity.isFinishing() || activity.isDestroyed()) return;
                if (latest == null) {
                    if (!silent) {
                        Toast.makeText(activity, "Update-Prüfung fehlgeschlagen (keine Verbindung zu GitHub).", Toast.LENGTH_SHORT).show();
                    }
                    return;
                }
                if (compareVersions(latest.version, current) > 0) {
                    showUpdateDialog(activity, current, latest);
                } else if (!silent) {
                    Toast.makeText(activity, "App ist aktuell (v" + current + ").", Toast.LENGTH_SHORT).show();
                }
            });
        }).start();
    }

    private static void showUpdateDialog(Activity activity, String current, ReleaseInfo release) {
        String notes = release.notes != null ? release.notes.trim() : "";
        if (notes.length() > 600) {
            notes = notes.substring(0, 600) + "…";
        }
        String msg = "Installiert: v" + current + "\nNeu verfügbar: v" + release.version
                + (notes.isEmpty() ? "" : "\n\n" + notes);

        new AlertDialog.Builder(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("App-Update verfügbar")
                .setMessage(msg)
                .setNegativeButton("Später", null)
                .setPositiveButton("Jetzt aktualisieren", (d, w) -> downloadAndInstall(activity, release))
                .show();
    }

    @SuppressWarnings("deprecation")
    private static void downloadAndInstall(Activity activity, ReleaseInfo release) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                    .setTitle("Berechtigung erforderlich")
                    .setMessage("Bitte erlaube „Aus dieser Quelle installieren“ für NexusPanel und tippe danach erneut auf „Update“.")
                    .setNegativeButton("Abbrechen", null)
                    .setPositiveButton("Einstellungen öffnen", (d, w) -> {
                        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + activity.getPackageName()));
                        activity.startActivity(i);
                    })
                    .show();
            return;
        }

        ProgressDialog pd = new ProgressDialog(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert);
        pd.setTitle("Lade Update v" + release.version + "…");
        pd.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        pd.setIndeterminate(false);
        pd.setMax(100);
        pd.setCancelable(false);
        pd.show();

        new Thread(() -> {
            File target = ApkFileProvider.getUpdateFile(activity);
            boolean ok = downloadFile(release.downloadUrl, target, pct ->
                    activity.runOnUiThread(() -> pd.setProgress(pct)));
            activity.runOnUiThread(() -> {
                pd.dismiss();
                if (!ok) {
                    Toast.makeText(activity, "Download fehlgeschlagen.", Toast.LENGTH_LONG).show();
                    return;
                }
                launchInstaller(activity);
            });
        }).start();
    }

    private static void launchInstaller(Activity activity) {
        try {
            Uri apkUri = ApkFileProvider.getUpdateUri();
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(activity, "Installer konnte nicht gestartet werden: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private interface ProgressCallback {
        void onProgress(int percent);
    }

    private static boolean downloadFile(String urlStr, File dest, ProgressCallback cb) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "NexusPanelApp");

            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null) return false;
                return downloadFile(loc, dest, cb);
            }
            if (code != 200) return false;

            long total = conn.getContentLengthLong();
            long readTotal = 0;
            try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(dest)) {
                byte[] buf = new byte[8192];
                int n;
                int lastPct = -1;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    readTotal += n;
                    if (total > 0) {
                        int pct = (int) Math.min(100, (readTotal * 100L) / total);
                        if (pct != lastPct) {
                            lastPct = pct;
                            cb.onProgress(pct);
                        }
                    }
                }
            }
            return dest.exists() && dest.length() > 1024;
        } catch (Exception e) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static final class ReleaseInfo {
        final String version;
        final String downloadUrl;
        final String notes;

        ReleaseInfo(String version, String downloadUrl, String notes) {
            this.version = version;
            this.downloadUrl = downloadUrl;
            this.notes = notes;
        }
    }

    private static ReleaseInfo fetchLatestApkRelease() {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(RELEASES_API);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "NexusPanelApp");

            if (conn.getResponseCode() != 200) return null;

            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
            }

            JSONArray releases = new JSONArray(sb.toString());
            ReleaseInfo best = null;
            for (int i = 0; i < releases.length(); i++) {
                JSONObject rel = releases.getJSONObject(i);
                if (rel.optBoolean("draft", false)) continue;
                String tag = rel.optString("tag_name", "");
                String ver = extractVersion(tag);
                if (ver.isEmpty()) continue;

                JSONArray assets = rel.optJSONArray("assets");
                if (assets == null) continue;
                String apkUrl = null;
                for (int j = 0; j < assets.length(); j++) {
                    JSONObject a = assets.getJSONObject(j);
                    String name = a.optString("name", "");
                    if (name.endsWith(".apk") && (name.equals(APK_ASSET_NAME) || name.startsWith("NexusPanel-android"))) {
                        apkUrl = a.optString("browser_download_url", null);
                        break;
                    }
                }
                if (apkUrl == null) continue;

                if (best == null || compareVersions(ver, best.version) > 0) {
                    best = new ReleaseInfo(ver, apkUrl, rel.optString("body", ""));
                }
            }
            return best;
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String extractVersion(String tag) {
        // Nur eigenstaendige Android-App-Releases (android-vX.Y.Z) auswerten,
        // damit Server-Updates (core-v*) keine unnoetigen App-Updates ausloesen.
        if (tag == null || !tag.startsWith("android-v")) return "";
        String cleaned = tag.substring("android-v".length()).trim();
        return cleaned.matches("^\\d+(\\.\\d+){0,2}.*") ? cleaned : "";
    }

    static int compareVersions(String a, String b) {
        String[] pa = a.split("\\.");
        String[] pb = b.split("\\.");
        int len = Math.max(pa.length, pb.length);
        for (int i = 0; i < len; i++) {
            int va = i < pa.length ? parseIntPrefix(pa[i]) : 0;
            int vb = i < pb.length ? parseIntPrefix(pb[i]) : 0;
            if (va != vb) return Integer.compare(va, vb);
        }
        return 0;
    }

    private static int parseIntPrefix(String s) {
        String digits = s.replaceAll("[^0-9].*$", "");
        if (digits.isEmpty()) return 0;
        try {
            return Integer.parseInt(digits);
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
