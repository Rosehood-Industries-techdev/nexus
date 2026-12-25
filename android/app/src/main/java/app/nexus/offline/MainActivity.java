package app.nexus.offline;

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
        super.onCreate(savedInstanceState);
        // Only UpdatePlugin goes online. The pages, which hold the person's data, cannot.
        getBridge().getWebView().getSettings().setBlockNetworkLoads(true);
        EdgeToEdge.enable(this);
    }
}
