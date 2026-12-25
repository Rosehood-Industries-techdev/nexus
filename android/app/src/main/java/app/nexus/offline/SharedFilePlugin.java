package app.nexus.offline;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** Takes a bank statement that was shared to Nexus from another app. It is read once, and no copy is kept. */
@CapacitorPlugin(name = "SharedFile")
public class SharedFilePlugin extends Plugin {

    private static final int MAX_BYTES = 10_000_000;

    private volatile Uri waiting;

    @Override
    public void load() {
        receive(getActivity().getIntent());
    }

    /** Nexus was already open. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (receive(intent)) notifyListeners("shared", new JSObject());
    }

    private boolean receive(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        // Opened again from the list of recent apps: that is not a new share.
        boolean old = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        Uri uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
        getActivity().setIntent(new Intent(Intent.ACTION_MAIN)); // so it is not taken twice
        if (old || uri == null || !isFromOtherApp(uri)) return false;
        waiting = uri;
        return true;
    }

    /** Another app could name one of Nexus's own files, or a path on the phone. Only what another app hands over is read. */
    private boolean isFromOtherApp(Uri uri) {
        if (!"content".equals(uri.getScheme()) || uri.getAuthority() == null) return false;
        String authority = uri.getAuthority().substring(uri.getAuthority().lastIndexOf('@') + 1);
        return !authority.startsWith(getContext().getPackageName());
    }

    /** Resolves { waiting }: whether a file was shared and not taken yet. */
    @PluginMethod
    public void check(PluginCall call) {
        call.resolve(new JSObject().put("waiting", waiting != null));
    }

    /** Resolves { name, data }, with the file in base64, or nothing if there is none. */
    @PluginMethod
    public void take(PluginCall call) {
        Uri uri = waiting;
        waiting = null;
        if (uri == null) {
            call.resolve();
            return;
        }
        getBridge().execute(() -> {
            try {
                byte[] bytes = read(uri);
                if (bytes == null) call.reject("That file is too big to be a statement.");
                else call.resolve(new JSObject().put("name", nameOf(uri)).put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)));
            } catch (Exception e) {
                call.reject("Nexus could not open that file. Save it on your phone first, then choose it here.");
            }
        });
    }

    /** The file's contents, or null if it is too big. */
    private byte[] read(Uri uri) throws IOException {
        try (InputStream in = getContext().getContentResolver().openInputStream(uri); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) throw new IOException("no stream");
            byte[] part = new byte[16384];
            for (int n = in.read(part); n >= 0; n = in.read(part)) {
                out.write(part, 0, n);
                if (out.size() > MAX_BYTES) return null;
            }
            return out.toByteArray();
        }
    }

    private String nameOf(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception e) {
            // The name is only for show.
        }
        return "Statement";
    }
}
