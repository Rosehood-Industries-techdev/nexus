package app.nexus.offline;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Android's own fingerprint or face check. Nexus only learns whether it passed. */
@CapacitorPlugin(name = "Biometric")
public class BiometricPlugin extends Plugin {

    // "Weak" also accepts face unlock on phones where Android allows it for apps.
    private static final int KIND = BiometricManager.Authenticators.BIOMETRIC_WEAK;

    /** Resolves { status }: "ready", "none-enrolled" or "unavailable". */
    @PluginMethod
    public void check(PluginCall call) {
        int result = BiometricManager.from(getContext()).canAuthenticate(KIND);
        String status = "unavailable";
        if (result == BiometricManager.BIOMETRIC_SUCCESS) status = "ready";
        else if (result == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) status = "none-enrolled";
        call.resolve(new JSObject().put("status", status));
    }

    /** Resolves { ok, message }. The message is empty when the person closed the prompt themselves. */
    @PluginMethod
    public void verify(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            // Android ignores the request while the app is in the background, so answer it here.
            if (getActivity().getSupportFragmentManager().isStateSaved()) {
                finish(call, false, "");
                return;
            }
            BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        finish(call, true, "");
                    }

                    @Override
                    public void onAuthenticationError(int code, @NonNull CharSequence message) {
                        boolean closed = code == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                            || code == BiometricPrompt.ERROR_USER_CANCELED
                            || code == BiometricPrompt.ERROR_CANCELED;
                        finish(call, false, closed ? "" : message.toString());
                    }
                });
            prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                .setTitle(call.getString("title", "Unlock Nexus"))
                .setNegativeButtonText(call.getString("cancel", "Use PIN"))
                .setAllowedAuthenticators(KIND)
                .setConfirmationRequired(false)
                .build());
        });
    }

    private void finish(PluginCall call, boolean ok, String message) {
        call.resolve(new JSObject().put("ok", ok).put("message", message));
    }
}
