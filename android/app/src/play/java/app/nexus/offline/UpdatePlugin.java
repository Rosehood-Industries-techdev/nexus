package app.nexus.offline;

import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The Google Play version of the updater: it only knows which version is installed.
 * Google Play does not allow an app to update itself, so this version never looks, downloads or installs.
 */
@CapacitorPlugin(name = "Update")
public class UpdatePlugin extends Plugin {

    /** Resolves { version, byStore }, the one installed now. */
    @PluginMethod
    public void current(PluginCall call) {
        try {
            String version = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).versionName;
            call.resolve(new JSObject().put("version", version).put("byStore", true));
        } catch (PackageManager.NameNotFoundException e) {
            call.reject("The version is not known.");
        }
    }
}
