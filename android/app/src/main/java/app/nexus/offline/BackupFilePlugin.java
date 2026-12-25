package app.nexus.offline;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Keeps one backup file up to date in a place the person picked, such as Google Drive or a memory card.
 * Nexus hands the file to that app and never goes online itself.
 */
@CapacitorPlugin(name = "BackupFile")
public class BackupFilePlugin extends Plugin {

    private static final int ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    /** Opens Android's "save as" screen. Resolves { uri, name, place, onPhone }, or an empty uri if it was closed. */
    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "nexus-backup.json"));
        try {
            startActivityForResult(call, intent, "picked");
        } catch (ActivityNotFoundException e) {
            call.reject("This phone has no screen for choosing a place.");
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (uri == null) {
            call.resolve(new JSObject().put("uri", ""));
            return;
        }
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, ACCESS);
        } catch (SecurityException e) {
            call.reject("That app does not let Nexus keep a file up to date. Choose another place.");
            return;
        }
        String authority = String.valueOf(uri.getAuthority());
        boolean onPhone = authority.equals("com.android.externalstorage.documents") || authority.startsWith("com.android.providers.");
        call.resolve(new JSObject().put("uri", uri.toString()).put("name", nameOf(uri)).put("place", placeOf(authority)).put("onPhone", onPhone));
    }

    /** Replaces the file's contents, then reads it back to be sure it is complete. */
    @PluginMethod
    public void write(PluginCall call) {
        Uri uri = Uri.parse(call.getString("uri", ""));
        byte[] wanted = call.getString("text", "").getBytes(StandardCharsets.UTF_8);
        getBridge().execute(() -> {
            try {
                try (OutputStream out = open(uri)) {
                    out.write(wanted);
                }
                if (Arrays.equals(wanted, read(uri))) call.resolve();
                else call.reject("The file was not saved completely.");
            } catch (SecurityException | FileNotFoundException e) {
                call.reject("Nexus can no longer reach the file. It may have been moved or deleted.");
            } catch (Exception e) {
                call.reject("The file could not be saved.");
            }
        });
    }

    /** Gives up access to a file that is no longer used. The file itself stays. */
    @PluginMethod
    public void release(PluginCall call) {
        try {
            getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(call.getString("uri", "")), ACCESS);
        } catch (SecurityException e) {
            // Access was already gone.
        }
        call.resolve();
    }

    /** "t" empties the file first, so a shorter backup leaves nothing of the old one behind. */
    private OutputStream open(Uri uri) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        OutputStream out;
        try {
            out = resolver.openOutputStream(uri, "wt");
        } catch (IllegalArgumentException | UnsupportedOperationException e) {
            out = resolver.openOutputStream(uri, "rwt");
        }
        if (out == null) throw new IOException("no stream");
        return out;
    }

    private byte[] read(Uri uri) throws IOException {
        try (InputStream in = getContext().getContentResolver().openInputStream(uri); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) return new byte[0];
            byte[] part = new byte[16384];
            for (int n = in.read(part); n >= 0; n = in.read(part)) out.write(part, 0, n);
            return out.toByteArray();
        }
    }

    private String nameOf(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception e) {
            // The name is only for show.
        }
        return "nexus-backup.json";
    }

    private String placeOf(String authority) {
        PackageManager packages = getContext().getPackageManager();
        ProviderInfo provider = packages.resolveContentProvider(authority, 0);
        return provider == null ? "" : provider.applicationInfo.loadLabel(packages).toString();
    }
}
