package app.nexus.offline;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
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

    private static final long READY_LIMIT = 6_000; // give up if the recognizer has not started by then

    private static final long CHECK_LIMIT = 3_000;
    private static final long RECONNECT_WAIT = 400;

    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private Intent request;
    private boolean listening;
    private boolean ready;
    private String language;
    private int retries;
    private int attempt; // goes up each time the person taps the microphone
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

    /** Resolves { status }: "listening", "denied", "unavailable", "no-language", or with `language`: "download" or "downloading". */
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
        // While a language is being fetched, the answer may never come. Then trying is the way to find out.
        final boolean[] answered = { false }; // every start gets one answer, also when it was stopped meanwhile
        final Runnable tryIt = () -> {
            if (answered[0]) return;
            answered[0] = true;
            if (mine == session) listen(call, wanted);
            else answer(call, "stopped", null);
        };
        main.postDelayed(tryIt, CHECK_LIMIT);
        recognizer.checkRecognitionSupport(requestFor(wanted), getContext().getMainExecutor(), new RecognitionSupportCallback() {
            @Override
            public void onSupportResult(@NonNull RecognitionSupport support) {
                if (answered[0]) return;
                if (mine != session) { tryIt.run(); return; }
                answered[0] = true;
                String installed = closest(wanted, support.getInstalledOnDeviceLanguages());
                if (installed != null) { listen(call, installed); return; }
                String coming = closest(wanted, support.getPendingOnDeviceLanguages());
                String possible = closest(wanted, support.getSupportedOnDeviceLanguages());
                close();
                if (coming != null) answer(call, "downloading", coming);
                else answer(call, possible == null ? "no-language" : "download", possible);
            }

            @Override
            public void onError(int error) {
                // Some phones cannot say which languages they have. Then trying is the way to find out.
                tryIt.run();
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

    @RequiresApi(Build.VERSION_CODES.S)
    private void listen(PluginCall call, String language) {
        this.language = language;
        request = requestFor(language);
        retries = 0;
        connect(RECONNECT_WAIT);
        answer(call, "listening", language);
        final int mine = attempt += 1;
        main.postDelayed(() -> {
            if (attempt != mine || ready || !listening) return;
            close();
            send("error", "not ready");
        }, READY_LIMIT);
    }

    /**
     * Listens with a new recognizer, after a short wait. Closing the one before it takes Android a moment,
     * and until then it would cut off the new one too.
     */
    @RequiresApi(Build.VERSION_CODES.S)
    private void connect(long wait) {
        close();
        listening = true;
        ready = false;
        final int mine = session;
        main.postDelayed(() -> {
            if (mine != session) return;
            lastHeard = System.currentTimeMillis();
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new Listener(mine));
            recognizer.startListening(request);
        }, wait);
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
            } else if (listening) { // still connecting
                close();
                send("end", "");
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
        if (!listening && recognizer == null) return;
        close();
        send("end", "");
    }

    @Override
    protected void handleOnDestroy() {
        close();
        super.handleOnDestroy();
    }

    @RequiresApi(Build.VERSION_CODES.S)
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
            if (!stopped && error == SpeechRecognizer.ERROR_SERVER_DISCONNECTED && retries < 3) {
                retries += 1;
                connect(RECONNECT_WAIT * retries);
                return;
            }
            close();
            if (error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE && !stopped) {
                notifyListeners("voice", new JSObject().put("type", "language").put("text", "").put("language", language).put("name", Locale.forLanguageTag(language).getDisplayName()));
                return;
            }
            send(stopped ? "end" : "error", String.valueOf(error));
        }

        @Override
        public void onReadyForSpeech(Bundle params) {
            if (mine != session || ready) return;
            ready = true;
            retries = 0;
            lastHeard = System.currentTimeMillis();
            send("ready", "");
        }

        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float level) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int type, Bundle params) {}
    }
}
