package de.nexuspanel.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.util.concurrent.atomic.AtomicInteger;

/**
 * Erstellt Benachrichtigungskanaele und zeigt klickbare Android-Benachrichtigungen an.
 */
public final class NotificationHelper {
    public static final String CHANNEL_ALERTS = "nexuspanel_alerts";
    public static final String CHANNEL_STATUS = "nexuspanel_status";
    public static final String EXTRA_PROFILE_ID = "nexuspanel_profile_id";

    private static final AtomicInteger NEXT_ID = new AtomicInteger(2000);

    private NotificationHelper() {}

    public static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel alerts = new NotificationChannel(
                CHANNEL_ALERTS,
                "Abstürze & Fehler",
                NotificationManager.IMPORTANCE_HIGH
        );
        alerts.setDescription("Sofortige Warnungen bei Server-Abstürzen, Fehlern und nicht erreichbaren Panels.");
        alerts.enableVibration(true);
        nm.createNotificationChannel(alerts);

        NotificationChannel status = new NotificationChannel(
                CHANNEL_STATUS,
                "Server-Status",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        status.setDescription("Hinweise, wenn Server gestoppt oder wieder gestartet werden.");
        nm.createNotificationChannel(status);
    }

    public static void notify(Context ctx, String profileId, String title, String message, boolean highPriority) {
        ensureChannels(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(ctx, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (profileId != null && !profileId.isEmpty()) {
            openIntent.putExtra(EXTRA_PROFILE_ID, profileId);
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        int id = NEXT_ID.incrementAndGet();
        PendingIntent pi = PendingIntent.getActivity(ctx, id, openIntent, flags);

        String channel = highPriority ? CHANNEL_ALERTS : CHANNEL_STATUS;
        Notification.Builder b = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                ? new Notification.Builder(ctx, channel)
                : new Notification.Builder(ctx);

        b.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(message)
                .setStyle(new Notification.BigTextStyle().bigText(message))
                .setAutoCancel(true)
                .setContentIntent(pi);

        try {
            nm.notify(id, b.build());
        } catch (SecurityException ignored) {
            // Android 13+: Berechtigung noch nicht erteilt
        }
    }
}
