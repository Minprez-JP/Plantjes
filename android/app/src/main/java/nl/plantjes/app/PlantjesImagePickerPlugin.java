package nl.plantjes.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.MimeTypeMap;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Opens one Android chooser that offers both the gallery and the camera.
 *
 * <p>The app deliberately declares no CAMERA permission. Launching
 * ACTION_IMAGE_CAPTURE delegates the capture to a camera app, which holds the
 * permission itself; the result is written to an app-private cache file through
 * our existing FileProvider. The caller receives the bytes as base64, enforces
 * the same format and size limits as the web build, and never needs a storage
 * permission.
 */
@CapacitorPlugin(name = "PlantjesImagePicker")
public class PlantjesImagePickerPlugin extends Plugin {
    private static final String TEMP_PREFIX = "plantjes-pick-";
    private static final long MAX_BYTES = 15L * 1024 * 1024;
    private static final Map<String, String> EXTENSIONS = new HashMap<>();

    static {
        EXTENSIONS.put("image/jpeg", "jpg");
        EXTENSIONS.put("image/png", "png");
        EXTENSIONS.put("image/webp", "webp");
        EXTENSIONS.put("image/avif", "avif");
        EXTENSIONS.put("image/bmp", "bmp");
        EXTENSIONS.put("image/gif", "gif");
    }

    @PluginMethod
    public void pick(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            resolveFailure(call, "unavailable");
            return;
        }

        cleanupStaleFiles();

        File cameraFile = new File(getContext().getCacheDir(),
            TEMP_PREFIX + System.currentTimeMillis() + ".jpg");
        Uri cameraUri;
        try {
            if (!cameraFile.createNewFile()) {
                resolveFailure(call, "error");
                return;
            }
            cameraUri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                cameraFile
            );
        } catch (Exception error) {
            //noinspection ResultOfMethodCallIgnored
            cameraFile.delete();
            resolveFailure(call, "error");
            return;
        }

        Intent cameraIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        cameraIntent.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
        cameraIntent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        );

        Intent galleryIntent = new Intent(Intent.ACTION_GET_CONTENT);
        galleryIntent.setType("image/*");
        galleryIntent.addCategory(Intent.CATEGORY_OPENABLE);

        Intent chooser = Intent.createChooser(galleryIntent, "Choose image");
        chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { cameraIntent });
        // The chooser is what we actually launch, so it must carry the grants
        // for the camera app that writes to the FileProvider cache file.
        chooser.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        );

        startActivityForResult(call, chooser, "onPickResult");
    }

    @ActivityCallback
    private void onPickResult(PluginCall call, ActivityResult result) {
        try {
            if (result.getResultCode() != Activity.RESULT_OK) {
                resolveCancelled(call);
                return;
            }

            Intent data = result.getData();
            Uri picked = data == null ? null : data.getData();

            byte[] bytes;
            String declared;
            if (picked != null) {
                ContentResolver resolver = getContext().getContentResolver();
                bytes = readBytes(resolver.openInputStream(picked));
                declared = resolver.getType(picked);
            } else {
                // The camera app wrote to our cache file and returns no data URI.
                File cameraFile = newestCameraFile();
                if (cameraFile == null) {
                    resolveCancelled(call);
                    return;
                }
                bytes = readBytes(new FileInputStream(cameraFile));
                declared = "image/jpeg";
            }

            if (bytes == null) {
                resolveFailure(call, "too-large");
                return;
            }
            if (bytes.length == 0) {
                resolveFailure(call, "invalid-format");
                return;
            }

            String mimeType = resolveMimeType(declared, bytes);
            if (mimeType == null) {
                resolveFailure(call, "invalid-format");
                return;
            }

            JSObject payload = new JSObject();
            payload.put("cancelled", false);
            payload.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
            payload.put("mimeType", mimeType);
            payload.put("fileName", TEMP_PREFIX + System.currentTimeMillis() + "." + EXTENSIONS.get(mimeType));
            call.resolve(payload);
        } catch (Exception error) {
            resolveFailure(call, "error");
        } finally {
            cleanupStaleFiles();
        }
    }

    /** Read at most one byte over the client limit so oversized files fail fast. */
    private byte[] readBytes(InputStream input) throws Exception {
        if (input == null) return null;
        try (InputStream stream = input) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            long total = 0;
            int read;
            while ((read = stream.read(buffer)) != -1) {
                total += read;
                if (total > MAX_BYTES) return null;
                output.write(buffer, 0, read);
            }
            return output.toByteArray();
        }
    }

    private File newestCameraFile() {
        File[] files = getContext().getCacheDir()
            .listFiles((dir, name) -> name.startsWith(TEMP_PREFIX) && name.endsWith(".jpg"));
        if (files == null || files.length == 0) return null;
        File newest = files[0];
        for (File file : files) {
            if (file.lastModified() > newest.lastModified()) newest = file;
        }
        return newest;
    }

    private static String resolveMimeType(String declared, byte[] bytes) {
        if (declared != null && EXTENSIONS.containsKey(declared)) return declared;

        String sniffed = sniffMimeType(bytes);
        if (sniffed != null) return sniffed;

        if (declared != null) {
            String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(declared);
            if (extension != null) {
                String fromExtension = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
                if (fromExtension != null && EXTENSIONS.containsKey(fromExtension)) return fromExtension;
            }
        }
        return null;
    }

    /** Recognise the accepted raster formats from their magic bytes. */
    private static String sniffMimeType(byte[] bytes) {
        if (bytes.length >= 3
            && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        if (bytes.length >= 8
            && (bytes[0] & 0xFF) == 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G') {
            return "image/png";
        }
        if (bytes.length >= 6
            && bytes[0] == 'G' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == '8') {
            return "image/gif";
        }
        if (bytes.length >= 12
            && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
            && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            return "image/webp";
        }
        if (bytes.length >= 2 && bytes[0] == 'B' && bytes[1] == 'M') {
            return "image/bmp";
        }
        if (bytes.length >= 12
            && bytes[4] == 'f' && bytes[5] == 't' && bytes[6] == 'y' && bytes[7] == 'p'
            && bytes[8] == 'a' && bytes[9] == 'v' && bytes[10] == 'i' && bytes[11] == 'f') {
            return "image/avif";
        }
        return null;
    }

    private void cleanupStaleFiles() {
        File[] files = getContext().getCacheDir().listFiles((dir, name) -> name.startsWith(TEMP_PREFIX));
        if (files == null) return;
        for (File file : files) {
            // Best effort: an interrupted pick must not leave photo bytes behind.
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }

    private void resolveCancelled(PluginCall call) {
        JSObject payload = new JSObject();
        payload.put("cancelled", true);
        call.resolve(payload);
    }

    private void resolveFailure(PluginCall call, String reason) {
        JSObject payload = new JSObject();
        payload.put("cancelled", false);
        payload.put("reason", reason);
        call.resolve(payload);
    }
}
