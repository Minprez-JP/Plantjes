package nl.plantjes.app;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/**
 * Stores the cloud session in EncryptedSharedPreferences so a cold start stays
 * signed in without keeping tokens in plaintext. The store is excluded from
 * Android backup and device transfer in res/xml/backup_rules.xml and
 * res/xml/data_extraction_rules.xml.
 */
@CapacitorPlugin(name = "SecureSession")
public class SecureSessionPlugin extends Plugin {
    private static final String PREFS_NAME = "plantjes_session";
    private static final String VALUE_KEY = "session";

    private SharedPreferences preferences() throws Exception {
        Context context = getContext();
        MasterKey masterKey = new MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build();
        return EncryptedSharedPreferences.create(
            context,
            PREFS_NAME,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        );
    }

    @PluginMethod
    public void read(PluginCall call) {
        try {
            JSObject result = new JSObject();
            String value = preferences().getString(VALUE_KEY, null);
            result.put("value", value == null ? JSONObject.NULL : value);
            call.resolve(result);
        } catch (Exception error) {
            // A corrupt Keystore entry must not crash the app; treat it as signed out.
            try {
                getContext().deleteSharedPreferences(PREFS_NAME);
            } catch (Exception ignored) {
                // Nothing else to do; the next sign-in rewrites the store.
            }
            JSObject result = new JSObject();
            result.put("value", JSONObject.NULL);
            call.resolve(result);
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        String value = call.getString("value");
        if (value == null) {
            call.reject("Missing session value");
            return;
        }
        try {
            preferences().edit().putString(VALUE_KEY, value).apply();
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not persist the cloud session", error);
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        try {
            preferences().edit().remove(VALUE_KEY).apply();
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not clear the cloud session", error);
        }
    }
}
