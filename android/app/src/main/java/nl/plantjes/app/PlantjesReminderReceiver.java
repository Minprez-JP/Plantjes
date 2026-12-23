package nl.plantjes.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.util.Calendar;
import java.util.Locale;

/**
 * Posts the opt-in daily watering reminder at 12:00 local time and schedules the
 * next day's alarm. The schedule map only holds local `YYYY-MM-DD` keys and
 * plant counts, so the notification copy never contains plant names or notes.
 */
public class PlantjesReminderReceiver extends BroadcastReceiver {
    static final String PREFS_NAME = "plantjes_reminders";
    static final String ENABLED_KEY = "daily_watering_enabled";
    static final String SCHEDULE_KEY = "watering_schedule";

    static final String EXTRA_OPEN_CARE_WATER = "nl.plantjes.app.extra.OPEN_CARE_WATER";

    private static final String ACTION_REMINDER = "nl.plantjes.app.action.WATERING_REMINDER";
    private static final String CHANNEL_ID = "plantjes_watering_reminder";
    private static final int ALARM_REQUEST_CODE = 4101;
    private static final int NOTIFICATION_ID = 4101;

    private static PendingIntent alarmIntent(Context context) {
        Intent intent = new Intent(context, PlantjesReminderReceiver.class)
            .setAction(ACTION_REMINDER);
        return PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    /** Next 12:00 in the device's current local time zone. */
    static long nextNoonMillis(long nowMillis) {
        Calendar calendar = Calendar.getInstance();
        calendar.setTimeInMillis(nowMillis);
        calendar.set(Calendar.HOUR_OF_DAY, 12);
        calendar.set(Calendar.MINUTE, 0);
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);
        if (calendar.getTimeInMillis() <= nowMillis) {
            calendar.add(Calendar.DAY_OF_YEAR, 1);
        }
        return calendar.getTimeInMillis();
    }

    /** Local calendar day key matching `toLocalDayKey` in the web layer. */
    static String localDayKey(long millis) {
        Calendar calendar = Calendar.getInstance();
        calendar.setTimeInMillis(millis);
        return String.format(
            Locale.US,
            "%04d-%02d-%02d",
            calendar.get(Calendar.YEAR),
            calendar.get(Calendar.MONTH) + 1,
            calendar.get(Calendar.DAY_OF_MONTH)
        );
    }

    private static boolean notificationsGranted(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            boolean runtimeGranted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;
            if (!runtimeGranted) return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    static void scheduleNext(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(ENABLED_KEY, false) || !notificationsGranted(context)) {
            cancel(context);
            return;
        }
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        // Inexact alarm avoids the Android 12+ exact-alarm permission; the
        // receiver schedules the following day's alarm after each run.
        alarmManager.setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            nextNoonMillis(System.currentTimeMillis()),
            alarmIntent(context)
        );
    }

    static void cancel(Context context) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager != null) {
            alarmManager.cancel(alarmIntent(context));
        }
    }

    private static int countForDay(SharedPreferences prefs, String dayKey) {
        String raw = prefs.getString(SCHEDULE_KEY, null);
        if (raw == null) return 0;
        try {
            return new JSONObject(raw).optInt(dayKey, 0);
        } catch (Exception error) {
            return 0;
        }
    }

    private static void ensureChannel(Context context, NotificationManager manager) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Daily watering reminder",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        channel.setDescription("One local reminder per day when plants need water.");
        manager.createNotificationChannel(channel);
    }

    private static void postNotification(Context context, int count) {
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        ensureChannel(context, manager);

        String body = count == 1
            ? "1 plant is a little thirsty today."
            : count + " plants are a little thirsty today.";
        // A broadcast receiver's context is not an activity context, so
        // FLAG_ACTIVITY_NEW_TASK is required to open Plantjes on tap.
        Intent launch = new Intent(context, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra(EXTRA_OPEN_CARE_WATER, true);
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            0,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_reminder_water)
            .setContentTitle("Don't forget to water your plants")
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(contentIntent);

        manager.notify(NOTIFICATION_ID, builder.build());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(ENABLED_KEY, false) || !notificationsGranted(context)) {
            cancel(context);
            return;
        }

        int count = countForDay(prefs, localDayKey(System.currentTimeMillis()));
        if (count > 0) postNotification(context, count);

        // Keep the daily chain alive even on days with no plants due.
        scheduleNext(context);
    }
}
