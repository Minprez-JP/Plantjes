package nl.plantjes.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Stores the opt-in daily watering reminder preference and requests Android 13+
 * notification permission only after the user turns the reminder on. The
 * preference never leaves the device and is kept separate from journal data.
 */
@CapacitorPlugin(
    name = "PlantjesReminder",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class PlantjesReminderPlugin extends Plugin {
    private static final String PREFS_NAME = "plantjes_reminders";
    private static final String ENABLED_KEY = "daily_watering_enabled";
    private static final String REQUESTED_KEY = "notification_permission_requested";

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private boolean notificationsGranted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ContextCompat.checkSelfPermission(
            getContext(),
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * `prompt` means Android can still show the in-app request; `denied` means a
     * request was already made and Android now only allows changing this in
     * Settings, so the UI must not keep prompting.
     */
    private String permissionStatus() {
        if (notificationsGranted()) return "granted";
        Activity activity = getActivity();
        if (activity != null && ActivityCompat.shouldShowRequestPermissionRationale(
            activity,
            Manifest.permission.POST_NOTIFICATIONS
        )) {
            return "prompt";
        }
        return preferences().getBoolean(REQUESTED_KEY, false) ? "denied" : "prompt";
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("enabled", preferences().getBoolean(ENABLED_KEY, false));
        result.put("permission", permissionStatus());
        call.resolve(result);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (notificationsGranted()) {
            resolvePermission(call, "granted");
            return;
        }
        preferences().edit().putBoolean(REQUESTED_KEY, true).apply();
        requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        resolvePermission(call, notificationsGranted() ? "granted" : permissionStatus());
    }

    private void resolvePermission(PluginCall call, String permission) {
        JSObject result = new JSObject();
        result.put("permission", permission);
        call.resolve(result);
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        Boolean requested = call.getBoolean("enabled");
        if (requested == null) {
            call.reject("Missing enabled value");
            return;
        }
        boolean enabled = requested && notificationsGranted();
        preferences().edit().putBoolean(ENABLED_KEY, enabled).apply();
        JSObject result = new JSObject();
        result.put("enabled", enabled);
        call.resolve(result);
    }
}
