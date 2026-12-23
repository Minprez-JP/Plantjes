package nl.plantjes.app;

import android.content.Intent;
import android.os.Bundle;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Keep the native splash until the first frame is drawn. The React
        // splash overlay then continues the same cream-and-green screen.
        SplashScreen.installSplashScreen(this);

        // Register before super.onCreate so the bridge exposes the plugin to the
        // WebView on the first page load.
        registerPlugin(SecureSessionPlugin.class);
        registerPlugin(PlantjesImagePickerPlugin.class);
        registerPlugin(PlantjesBackupPlugin.class);
        registerPlugin(PlantjesReminderPlugin.class);
        registerPlugin(PlantjesCalendarPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Cold start from a watering reminder: remember the destination for the
        // web shell so it routes only after startup gating completes.
        if (isReminderOpenIntent(getIntent())) {
            PlantjesReminderPlugin.markPendingCareWaterOpen();
        }

        // Capacitor has no built-in hardware back handler. Ask the web shell
        // first so it can close a dialog, menu or screen before the app exits.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript(
                    "(function(){"
                        + "var e=new CustomEvent('plantjes:back',{cancelable:true});"
                        + "window.dispatchEvent(e);"
                        + "return e.defaultPrevented;"
                        + "})()",
                    handled -> {
                        if (!"true".equals(handled)) {
                            moveTaskToBack(true);
                        }
                    }
                );
            }
        });
    }

    private static boolean isReminderOpenIntent(Intent intent) {
        return intent != null && intent.getBooleanExtra(
            PlantjesReminderReceiver.EXTRA_OPEN_CARE_WATER,
            false
        );
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (!isReminderOpenIntent(intent)) return;

        // Backgrounded tap: the WebView is already loaded, so notify the shell
        // immediately and also keep the pending flag for cold-start timing.
        PlantjesReminderPlugin.markPendingCareWaterOpen();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "(function(){window.dispatchEvent(new CustomEvent('plantjes:reminder-open'));})()",
                null
            );
        }
    }
}
