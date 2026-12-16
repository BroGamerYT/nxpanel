package de.nexuspanel.app;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * Speichert alle vom Nutzer konfigurierbaren Benachrichtigungs-Einstellungen
 * sowie die zuletzt gesehenen Server-Zustaende fuer die Aenderungserkennung.
 */
public final class NotificationSettings {
    private static final String PREFS = "nexuspanel_notify_prefs";
    private static final String STATE_PREFS = "nexuspanel_monitor_state";

    private final SharedPreferences prefs;
    private final SharedPreferences statePrefs;

    public NotificationSettings(Context ctx) {
        Context app = ctx.getApplicationContext();
        this.prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        this.statePrefs = app.getSharedPreferences(STATE_PREFS, Context.MODE_PRIVATE);
    }

    public boolean isEnabled() {
        return prefs.getBoolean("enabled", true);
    }

    public void setEnabled(boolean value) {
        prefs.edit().putBoolean("enabled", value).apply();
    }

    public boolean isNotifyOnCrash() {
        return prefs.getBoolean("on_crash", true);
    }

    public void setNotifyOnCrash(boolean value) {
        prefs.edit().putBoolean("on_crash", value).apply();
    }

    public boolean isNotifyOnPanelDown() {
        return prefs.getBoolean("on_panel_down", true);
    }

    public void setNotifyOnPanelDown(boolean value) {
        prefs.edit().putBoolean("on_panel_down", value).apply();
    }

    public boolean isNotifyOnOffline() {
        return prefs.getBoolean("on_offline", true);
    }

    public void setNotifyOnOffline(boolean value) {
        prefs.edit().putBoolean("on_offline", value).apply();
    }

    public boolean isNotifyOnOnline() {
        return prefs.getBoolean("on_online", false);
    }

    public void setNotifyOnOnline(boolean value) {
        prefs.edit().putBoolean("on_online", value).apply();
    }

    /** Pruef-Intervall in Minuten (Android JobScheduler Minimum: 15 Minuten). */
    public int getIntervalMinutes() {
        int val = prefs.getInt("interval_min", 15);
        return Math.max(15, val);
    }

    public void setIntervalMinutes(int minutes) {
        prefs.edit().putInt("interval_min", Math.max(15, minutes)).apply();
    }

    /** Biometrischer Schutz (Fingerabdruck / Gesicht / PIN) fuer App-Zugang & Auto-Login. */
    public boolean isBiometricLoginEnabled() {
        return prefs.getBoolean("biometric_login", false);
    }

    public void setBiometricLoginEnabled(boolean value) {
        prefs.edit().putBoolean("biometric_login", value).apply();
    }

    public String getLastServerStatus(String profileId, String serverId) {
        return statePrefs.getString("srv_" + profileId + "_" + serverId, null);
    }

    public void setLastServerStatus(String profileId, String serverId, String status) {
        statePrefs.edit().putString("srv_" + profileId + "_" + serverId, status).apply();
    }

    public boolean wasPanelDown(String profileId) {
        return statePrefs.getBoolean("down_" + profileId, false);
    }

    public void setPanelDown(String profileId, boolean down) {
        statePrefs.edit().putBoolean("down_" + profileId, down).apply();
    }

    public long getLastNotifId(String profileId) {
        return statePrefs.getLong("notif_id_" + profileId, 0L);
    }

    public void setLastNotifId(String profileId, long id) {
        statePrefs.edit().putLong("notif_id_" + profileId, id).apply();
    }
}
