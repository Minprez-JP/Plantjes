package nl.plantjes.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Writes a `.plantjes` backup through Android's system Save-as picker.
 *
 * <p>The Android WebView ignores blob downloads, so the browser anchor flow
 * cannot save a file. ACTION_CREATE_DOCUMENT lets the user choose a
 * destination without a storage permission; the returned URI is written
 * directly through ContentResolver. The caller only reports success after this
 * method has written and closed the stream.
 */
@CapacitorPlugin(name = "PlantjesBackup")
public class PlantjesBackupPlugin extends Plugin {
    private static final int MAX_NAME_LENGTH = 120;
    private static final String FALLBACK_NAME = "plantjes-backup.plantjes";
    private static final String CONTENT_KEY = "content";
    private static final String STAGED_PATH_KEY = "stagedPath";
    private static final String STAGED_PREFIX = "plantjes-backup-";
    private static final String STAGED_SUFFIX = ".tmp";

    /**
     * Capacitor serialises the pending plugin call into the activity saved
     * state when the Save-as picker takes the foreground. A journal with photos
     * can be several megabytes, which exceeds the Binder transaction limit and
     * kills the process before the picker returns (leaving a 0-byte file), so
     * the payload is staged on disk and removed from the call first.
     */
    @PluginMethod
    public void save(PluginCall call) {
        String fileName = call.getString("fileName", "");
        String content = call.getString(CONTENT_KEY);
        if (fileName == null || fileName.trim().isEmpty() || content == null) {
            resolveFailure(call, "invalid");
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            resolveFailure(call, "unavailable");
            return;
        }

        String stagedPath;
        try {
            stagedPath = stageContent(content);
        } catch (IOException error) {
            resolveFailure(call, "error");
            return;
        }

        call.getData().remove(CONTENT_KEY);
        call.getData().put(STAGED_PATH_KEY, stagedPath);

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        // A generic type keeps the document provider from appending a JSON
        // extension to the requested `.plantjes` name.
        intent.setType("application/octet-stream");
        intent.putExtra(Intent.EXTRA_TITLE, sanitizeName(fileName));

        startActivityForResult(call, intent, "onSaveResult");
    }

    @ActivityCallback
    private void onSaveResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        String stagedPath = call.getString(STAGED_PATH_KEY);
        if (result.getResultCode() != Activity.RESULT_OK) {
            deleteStaged(stagedPath);
            resolveCancelled(call);
            return;
        }

        Intent data = result.getData();
        Uri target = data == null ? null : data.getData();
        File staged = stagedPath == null ? null : new File(stagedPath);
        if (target == null || staged == null || !staged.isFile()) {
            deleteStaged(stagedPath);
            resolveFailure(call, "invalid");
            return;
        }

        try (InputStream input = new FileInputStream(staged)) {
            ContentResolver resolver = getContext().getContentResolver();
            try (OutputStream output = resolver.openOutputStream(target, "wt")) {
                if (output == null) {
                    resolveFailure(call, "error");
                    return;
                }
                byte[] buffer = new byte[8192];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    output.write(buffer, 0, read);
                }
                output.flush();
            }
            JSObject payload = new JSObject();
            payload.put("status", "saved");
            call.resolve(payload);
        } catch (Exception error) {
            resolveFailure(call, "error");
        } finally {
            deleteStaged(stagedPath);
        }
    }

    /** Cleans up staged payloads whose Save-as call never returned. */
    @Override
    public void load() {
        cleanupStaged(getContext().getCacheDir());
    }

    private String stageContent(String content) throws IOException {
        File directory = getContext().getCacheDir();
        cleanupStaged(directory);
        File staged = File.createTempFile(STAGED_PREFIX, STAGED_SUFFIX, directory);
        try (FileOutputStream output = new FileOutputStream(staged)) {
            output.write(content.getBytes(StandardCharsets.UTF_8));
        }
        return staged.getAbsolutePath();
    }

    private static void cleanupStaged(File directory) {
        File[] files = stagedFiles(directory);
        if (files == null) return;
        for (File file : files) {
            // Keep a payload that the current Save-as call may still need.
            if (System.currentTimeMillis() - file.lastModified() > 24 * 60 * 60 * 1000L) {
                file.delete();
            }
        }
    }

    private static File[] stagedFiles(File directory) {
        return directory.listFiles(
            (dir, name) -> name.startsWith(STAGED_PREFIX) && name.endsWith(STAGED_SUFFIX)
        );
    }

    private static void deleteStaged(String path) {
        if (path != null) new File(path).delete();
    }

    /** Keep the suggested name safe for document providers that reject separators. */
    private static String sanitizeName(String value) {
        String name = value.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-").trim();
        if (name.isEmpty()) return FALLBACK_NAME;
        return name.length() > MAX_NAME_LENGTH ? name.substring(0, MAX_NAME_LENGTH) : name;
    }

    private void resolveCancelled(PluginCall call) {
        JSObject payload = new JSObject();
        payload.put("status", "cancelled");
        call.resolve(payload);
    }

    private void resolveFailure(PluginCall call, String reason) {
        JSObject payload = new JSObject();
        payload.put("status", "failed");
        payload.put("reason", reason);
        call.resolve(payload);
    }
}
