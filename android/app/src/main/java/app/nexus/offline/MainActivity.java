package app.nexus.offline;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PrivacyPlugin.class);
        registerPlugin(BiometricPlugin.class);
        registerPlugin(BackupFilePlugin.class);
        registerPlugin(UpdatePlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(SharedFilePlugin.class);
        registerPlugin(VoicePlugin.class);
        // Android can bring back an old screen with the intent it began with. A file shared back then is not shared again.
        if (savedInstanceState != null) setIntent(new Intent(Intent.ACTION_MAIN));
        super.onCreate(savedInstanceState);
        // Only UpdatePlugin of the GitHub version goes online. The pages, which hold the person's data, cannot.
        getBridge().getWebView().getSettings().setBlockNetworkLoads(true);
        EdgeToEdge.enable(this);
    }
}
