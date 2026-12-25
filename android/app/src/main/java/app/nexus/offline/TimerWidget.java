package app.nexus.offline;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

/** The home screen widget that starts and stops a focus session. Android runs the clock itself, so it costs no battery. */
public class TimerWidget extends AppWidgetProvider {

    private static final String START = "app.nexus.offline.TIMER_START";
    private static final String STOP = "app.nexus.offline.TIMER_STOP";
    /** The same names as ACTIVITIES in js/app.js. */
    private static final String[] ACTIVITIES = { "study", "reading", "workout", "work" };
    private static final int[] LABELS = { R.string.timer_study, R.string.timer_reading, R.string.timer_workout, R.string.timer_work };
    private static final int[] BUTTONS = { R.id.timer_study, R.id.timer_reading, R.id.timer_workout, R.id.timer_work };

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (START.equals(action)) {
            WidgetData.startTimer(context, intent.getStringExtra("activity"));
            WidgetPlugin.ticked();
            refresh(context);
        } else if (STOP.equals(action)) {
            WidgetData.stopTimer(context, intent.getLongExtra("startedAt", 0));
            WidgetPlugin.ticked();
            refresh(context);
        } else if (Intent.ACTION_TIME_CHANGED.equals(action)) {
            refresh(context);
        } else {
            super.onReceive(context, intent);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context);
    }

    private static String label(Context context, String activity) {
        for (int i = 0; i < ACTIVITIES.length; i++) if (ACTIVITIES[i].equals(activity)) return context.getString(LABELS[i]);
        return context.getString(R.string.timer_title);
    }

    private static PendingIntent send(Context context, int number, Intent intent) {
        return PendingIntent.getBroadcast(context, number, intent.setClass(context, TimerWidget.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TimerWidget.class));
        if (ids.length == 0) return;

        WidgetData.Timer timer = WidgetData.timer(context);
        boolean running = timer.startedAt > 0;
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_timer);
        views.setViewVisibility(R.id.timer_idle, running ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.timer_running, running ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.timer_activity, label(context, timer.activity));
        // The clock counts from the phone's own start, which does not change when the time is set.
        views.setChronometer(R.id.timer_clock, SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - timer.startedAt), null, running);

        String hint = context.getString(R.string.timer_hint);
        if (timer.lastActivity != null) {
            hint = timer.lastMinutes > 0
                ? context.getString(R.string.timer_saved, timer.lastMinutes, label(context, timer.lastActivity))
                : context.getString(R.string.timer_short);
        }
        views.setTextViewText(R.id.timer_hint, hint);

        for (int i = 0; i < BUTTONS.length; i++) views.setOnClickPendingIntent(BUTTONS[i], send(context, 10 + i, new Intent(START).putExtra("activity", ACTIVITIES[i])));
        views.setOnClickPendingIntent(R.id.timer_stop, send(context, 20, new Intent(STOP).putExtra("startedAt", timer.startedAt)));
        PendingIntent open = TodayWidget.openNexus(context);
        views.setOnClickPendingIntent(R.id.timer_hint, open);
        views.setOnClickPendingIntent(R.id.timer_info, open);

        WidgetColors colors = WidgetColors.of(context, timer.theme);
        if (colors != null) {
            views.setInt(android.R.id.background, "setBackgroundResource", colors.background);
            for (int id : new int[] { R.id.timer_study, R.id.timer_reading, R.id.timer_workout, R.id.timer_work, R.id.timer_stop }) {
                views.setInt(id, "setBackgroundResource", colors.button);
                views.setTextColor(id, colors.text);
            }
            views.setTextColor(R.id.timer_clock, colors.text);
            views.setTextColor(R.id.timer_activity, colors.muted);
            views.setTextColor(R.id.timer_hint, colors.muted);
        }
        manager.updateAppWidget(ids, views);
    }
}
