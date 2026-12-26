package app.nexus.offline;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Turns speech into text with the recognizer that works on the phone itself. Android's ordinary one can send
 * sound to a server, so Nexus never uses that: without the offline one there is no voice typing.
 */
@CapacitorPlugin(name = "Voice", permissions = @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }))
public class VoicePlugin extends Plugin {

    private static final long QUIET_LIMIT = 20_000; // stop by itself after this long without a word

    private SpeechRecognizer recognizer;
    private Intent request;
    private boolean listening;
    private long lastHeard;
    private int session; // answers of an earlier recognizer are ignored

    /** Resolves { offline }: whether this phone can do it without the internet. */
    @PluginMethod
    public void check(PluginCall call) {
        call.resolve(new JSObject().put("offline", canOffline()));
    }

    private boolean canOffline() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
    }

    /** Resolves { status }: "listening", "denied", "unavailable", "no-language" or "download" (with `language`). */
    @PluginMethod
    public void start(PluginCall call) {
        if (!canOffline()) answer(call, "unavailable", null);
        else if (getPermissionState("microphone") != PermissionState.GRANTED) requestPermissionForAlias("microphone", call, "afterPermission");
        else getActivity().runOnUiThread(() -> prepare(call));
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) answer(call, "denied", null);
        else getActivity().runOnUiThread(() -> prepare(call));
    }

    private static void answer(PluginCall call, String status, String language) {
        JSObject result = new JSObject().put("status", status);
        if (language != null) {
            result.put("language", language);
            result.put("name", Locale.forLanguageTag(language).getDisplayName());
        }
        call.resolve(result);
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private void prepare(PluginCall call) {
        close();
        String wanted = Locale.getDefault().toLanguageTag();
        recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            listen(call, wanted);
            return;
        }
        final int mine = session;
        recognizer.checkRecognitionSupport(requestFor(wanted), getContext().getMainExecutor(), new RecognitionSupportCallback() {
            @Override
            public void onSupportResult(@NonNull RecognitionSupport support) {
                if (mine != session) { answer(call, "stopped", null); return; }
                String installed = closest(wanted, support.getInstalledOnDeviceLanguages());
                if (installed != null) { listen(call, installed); return; }
                String possible = closest(wanted, support.getPendingOnDeviceLanguages());
                if (possible == null) possible = closest(wanted, support.getSupportedOnDeviceLanguages());
                close();
                answer(call, possible == null ? "no-language" : "download", possible);
            }

            @Override
            public void onError(int error) {
                // Some phones cannot say which languages they have. Then trying is the way to find out.
                if (mine != session) answer(call, "stopped", null);
                else listen(call, wanted);
            }
        });
    }

    /** The language itself, or the same one from another country: en-US for en-ZA. */
    private static String closest(String wanted, List<String> languages) {
        String base = Locale.forLanguageTag(wanted).getLanguage();
        String other = null;
        for (String tag : languages) {
            if (tag.equalsIgnoreCase(wanted)) return tag;
            if (!Locale.forLanguageTag(tag).getLanguage().equals(base)) continue;
            if (other == null || tag.equalsIgnoreCase("en-GB")) other = tag;
        }
        return other;
    }

    private Intent requestFor(String language) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) intent.putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY);
        return intent;
    }

    private void listen(PluginCall call, String language) {
        request = requestFor(language);
        listening = true;
        lastHeard = System.currentTimeMillis();
        recognizer.setRecognitionListener(new Listener(session));
        recognizer.startListening(request);
        answer(call, "listening", language);
    }

    /** Asks Android to fetch a language for its offline recognizer. Android does this itself; Nexus sends nothing. */
    @PluginMethod
    public void download(PluginCall call) {
        String language = call.getString("language");
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || language == null || !canOffline()) { call.reject("Not available"); return; }
        getActivity().runOnUiThread(() -> {
            close();
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            recognizer.triggerModelDownload(requestFor(language));
            call.resolve();
        });
    }

    /** Stops listening. The last words still come, followed by "end". */
    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (listening && recognizer != null) {
                listening = false;
                recognizer.stopListening();
            }
            call.resolve();
        });
    }

    /** Stops at once, without waiting for the last words. */
    @PluginMethod
    public void cancel(PluginCall call) {
        getActivity().runOnUiThread(() -> { close(); call.resolve(); });
    }

    private void close() {
        session += 1;
        listening = false;
        if (recognizer != null) recognizer.destroy();
        recognizer = null;
    }

    private void send(String type, String text) {
        notifyListeners("voice", new JSObject().put("type", type).put("text", text));
    }

    /** Never listen while Nexus is not on the screen. */
    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (recognizer == null || !listening) return;
        close();
        send("end", "");
    }

    @Override
    protected void handleOnDestroy() {
        close();
        super.handleOnDestroy();
    }

    private class Listener implements RecognitionListener {

        private final int mine;

        Listener(int mine) { this.mine = mine; }

        private String textOf(Bundle results) {
            ArrayList<String> texts = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            return texts == null || texts.isEmpty() || texts.get(0) == null ? "" : texts.get(0);
        }

        /** The recognizer stops at every pause, so start it again until the person taps Stop. */
        private void next() {
            if (listening && System.currentTimeMillis() - lastHeard < QUIET_LIMIT) {
                recognizer.startListening(request);
                return;
            }
            close();
            send("end", "");
        }

        @Override
        public void onPartialResults(Bundle results) {
            if (mine != session) return;
            String text = textOf(results);
            if (text.isEmpty()) return;
            lastHeard = System.currentTimeMillis();
            send("partial", text);
        }

        @Override
        public void onResults(Bundle results) {
            if (mine != session) return;
            String text = textOf(results);
            if (!text.isEmpty()) {
                lastHeard = System.currentTimeMillis();
                send("final", text);
            }
            next();
        }

        @Override
        public void onError(int error) {
            if (mine != session) return;
            if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) { next(); return; }
            boolean stopped = !listening;
            close();
            send(stopped ? "end" : "error", String.valueOf(error));
        }

        @Override public void onReadyForSpeech(Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float level) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int type, Bundle params) {}
    }
}
