package app.nexus.offline;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Looks for a newer Nexus on its GitHub page, downloads it and hands it to Android's installer.
 * This is the only part of Nexus that goes online. It sends nothing about the person or their data,
 * and the addresses are fixed here, so the web pages cannot make it go anywhere else.
 */
@CapacitorPlugin(name = "Update")
public class UpdatePlugin extends Plugin {

    // GitHub's own number for the Nexus project. It stays the same when the account or the project gets another name.
    private static final String LATEST = "https://api.github.com/repositories/1511087483/releases/latest";
    private static final Pattern DOWNLOAD = Pattern.compile("https://github\\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+/releases/download/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+\\.apk");
    private static final long MOST_BYTES = 100L * 1024 * 1024;
    private static final int WAIT = 15000;

    private volatile String apkUrl;
    private volatile String apkHash;
    private volatile boolean busy;

    private File apk() {
        return new File(new File(getContext().getCacheDir(), "updates"), "nexus.apk");
    }

    /** A download that was installed, or left unfinished, is of no more use. */
    @Override
    public void load() {
        apk().delete();
    }

    /** Resolves { version }, the one installed now. Does not go online. */
    @PluginMethod
    public void current(PluginCall call) {
        try {
            call.resolve(new JSObject().put("version", installed().versionName));
        } catch (PackageManager.NameNotFoundException e) {
            call.reject("The version is not known.");
        }
    }

    /** Resolves { version, size, notes } of the newest release. */
    @PluginMethod
    public void check(PluginCall call) {
        new Thread(() -> {
            try {
                HttpURLConnection connection = connect(LATEST);
                JSONObject release;
                try (InputStream in = connection.getInputStream()) {
                    release = new JSONObject(readText(in));
                } finally {
                    connection.disconnect();
                }
                JSONArray assets = release.getJSONArray("assets");
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject asset = assets.getJSONObject(i);
                    String url = asset.getString("browser_download_url");
                    String hash = asset.optString("digest");
                    if (!DOWNLOAD.matcher(url).matches() || !hash.startsWith("sha256:")) continue;
                    apkUrl = url;
                    apkHash = hash.substring(7);
                    call.resolve(new JSObject().put("version", release.getString("tag_name").replaceFirst("^v", "")).put("size", asset.getLong("size"))
                        .put("notes", release.isNull("body") ? "" : release.optString("body")));
                    return;
                }
                call.reject("The newest version has no app file yet. Try again later.");
            } catch (Exception e) {
                call.reject("Nexus could not reach GitHub. Check your internet connection and try again.");
            }
        }).start();
    }

    /** Downloads what check() found and makes sure it is complete, is Nexus and is newer. Sends "progress" events with { percent }. */
    @PluginMethod
    public void download(PluginCall call) {
        String url = apkUrl;
        if (url == null) {
            call.reject("Check for updates first.");
            return;
        }
        if (busy) {
            call.reject("The update is already being downloaded.");
            return;
        }
        busy = true;
        new Thread(() -> {
            String problem = null;
            try {
                if (!save(url).equalsIgnoreCase(apkHash)) problem = "The download was damaged. Please try again.";
                else if (!isNewerNexus()) problem = "The downloaded file is not a newer Nexus, so it was not used.";
            } catch (Exception e) {
                problem = "The update could not be downloaded. Check your internet connection and try again.";
            }
            busy = false;
            if (problem == null) {
                call.resolve();
            } else {
                apk().delete();
                call.reject(problem);
            }
        }).start();
    }

    /** Opens Android's installer. The first time, Android asks to allow installs from Nexus. */
    @PluginMethod
    public void install(PluginCall call) {
        if (!apk().exists()) {
            call.reject("Download the update first.");
        } else if (getContext().getPackageManager().canRequestPackageInstalls()) {
            openInstaller(call);
        } else {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            try {
                startActivityForResult(call, intent, "allowed");
            } catch (ActivityNotFoundException e) {
                call.reject("Allow Nexus to install apps in your phone's settings, then try again.");
            }
        }
    }

    @ActivityCallback
    private void allowed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (getContext().getPackageManager().canRequestPackageInstalls()) openInstaller(call);
        else call.reject("Android needs your permission before Nexus can update itself.");
    }

    private void openInstaller(PluginCall call) {
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk());
        Intent intent = new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            Activity activity = getActivity();
            activity.startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("This phone could not open the installer.");
        }
    }

    private HttpURLConnection connect(String address) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(WAIT);
        connection.setReadTimeout(WAIT);
        connection.setUseCaches(false);
        // GitHub wants a name; without this Android would send the phone's model.
        connection.setRequestProperty("User-Agent", "Nexus");
        if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
            connection.disconnect();
            throw new IOException("unexpected answer");
        }
        return connection;
    }

    private String readText(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[16384];
        for (int n = in.read(part); n >= 0; n = in.read(part)) {
            out.write(part, 0, n);
            if (out.size() > 1024 * 1024) throw new IOException("too long");
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    /** Saves the file and returns its SHA-256. */
    private String save(String url) throws Exception {
        File file = apk();
        file.getParentFile().mkdirs();
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        HttpURLConnection connection = connect(url);
        try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(file)) {
            long total = connection.getContentLengthLong();
            long done = 0;
            int shown = -1;
            byte[] part = new byte[65536];
            for (int n = in.read(part); n >= 0; n = in.read(part)) {
                out.write(part, 0, n);
                digest.update(part, 0, n);
                done += n;
                if (done > MOST_BYTES) throw new IOException("too big");
                int percent = total > 0 ? (int) (done * 100 / total) : 0;
                if (percent / 5 != shown) {
                    shown = percent / 5;
                    notifyListeners("progress", new JSObject().put("percent", percent));
                }
            }
        } finally {
            connection.disconnect();
        }
        StringBuilder hash = new StringBuilder();
        for (byte b : digest.digest()) hash.append(String.format("%02x", b));
        return hash.toString();
    }

    private PackageInfo installed() throws PackageManager.NameNotFoundException {
        return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
    }

    /** Android itself refuses an update that is not signed with the same key. This only gives a clearer message for the rest. */
    private boolean isNewerNexus() throws PackageManager.NameNotFoundException {
        PackageInfo info = getContext().getPackageManager().getPackageArchiveInfo(apk().getPath(), 0);
        return info != null && getContext().getPackageName().equals(info.packageName)
            && PackageInfoCompat.getLongVersionCode(info) > PackageInfoCompat.getLongVersionCode(installed());
    }
}
