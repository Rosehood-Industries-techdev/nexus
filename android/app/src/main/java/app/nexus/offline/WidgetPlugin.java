package app.nexus.offline;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The link between Nexus and its home screen widgets (js/widget.js). */
@CapacitorPlugin(name = "Widget")
public class WidgetPlugin extends Plugin {

    private static volatile WidgetPlugin running;

    @Override
    public void load() {
        running = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (running == this) running = null;
    }

    /** Lets Nexus know at once if it is open. Otherwise it looks when it opens. */
    static void ticked() {
        WidgetPlugin plugin = running;
        if (plugin != null) plugin.notifyListeners("ticked", new JSObject());
    }

    /** Resolves { ticks }, those Nexus has not confirmed yet. */
    @PluginMethod
    public void ticks(PluginCall call) {
        call.resolve(new JSObject().put("ticks", WidgetData.ticks(getContext())));
    }

    /** Takes { data, applied }: what to show from now on, and the last tick that is already part of it. */
    @PluginMethod
    public void update(PluginCall call) {
        WidgetData.save(getContext(), call.getString("data", "{}"), call.getInt("applied", 0));
        TodayWidget.refresh(getContext());
        TimerWidget.refresh(getContext());
        call.resolve();
    }

    /** Takes { timer }: the focus timer instead of the list for today. Resolves { asked }: whether this home screen can show Android's "add widget" question. */
    @PluginMethod
    public void add(PluginCall call) {
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        boolean asked = manager.isRequestPinAppWidgetSupported()
            && manager.requestPinAppWidget(new ComponentName(getContext(), Boolean.TRUE.equals(call.getBoolean("timer", false)) ? TimerWidget.class : TodayWidget.class), null, null);
        call.resolve(new JSObject().put("asked", asked));
    }
}
