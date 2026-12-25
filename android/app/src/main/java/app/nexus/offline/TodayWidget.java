package app.nexus.offline;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.ZoneId;

/** The home screen widget: today's habits and tasks, to tick off without opening Nexus. */
public class TodayWidget extends AppWidgetProvider {

    private static final String TICK = "app.nexus.offline.TICK";
    private static final String NEW_DAY = "app.nexus.offline.NEW_DAY";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (TICK.equals(action)) {
            String day = intent.getStringExtra("day");
            String id = intent.getStringExtra("id");
            // A tap on a list that still shows yesterday only brings it up to date.
            if (id != null && WidgetData.today().equals(day)) {
                boolean on = intent.getBooleanExtra("on", true);
                WidgetData.tick(context, intent.getStringExtra("kind"), id, day, on);
                try {
                    WidgetReminders.ticked(context, id, intent.getStringExtra("reminderDay"), on);
                } catch (RuntimeException e) {
                    Log.w("Nexus", "The reminder could not be changed", e); // the tick itself is safe
                }
                WidgetPlugin.ticked();
            }
            refresh(context);
        } else if (NEW_DAY.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            refresh(context);
        } else {
            super.onReceive(context, intent);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context);
    }

    static Intent tick(WidgetData.Row row, String day) {
        return new Intent().putExtra("kind", row.kind).putExtra("id", row.id).putExtra("day", day).putExtra("on", !row.done).putExtra("reminderDay", row.reminderDay);
    }

    static PendingIntent openNexus(Context context) {
        return PendingIntent.getActivity(context, 0,
            new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Draws every copy of the widget again. */
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TodayWidget.class));
        if (ids.length == 0) return;

        WidgetData.View data = WidgetData.view(context);
        int done = 0;
        for (WidgetData.Row row : data.rows) if (row.done) done++;

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_today);
        views.setTextViewText(R.id.widget_count, data.rows.isEmpty() ? "" : done + " of " + data.rows.size() + " done");
        views.setTextViewText(R.id.widget_empty, context.getString(
            data.empty ? R.string.widget_first : data.locked ? R.string.widget_locked : R.string.widget_clear));
        WidgetColors colors = WidgetColors.of(context, data.theme);
        if (colors != null) {
            views.setInt(android.R.id.background, "setBackgroundResource", colors.background);
            views.setTextColor(R.id.widget_title, colors.text);
            views.setTextColor(R.id.widget_count, colors.muted);
            views.setTextColor(R.id.widget_empty, colors.muted);
        }

        // From Android 12 the rows go along with the rest, so the heading and the list always match.
        boolean together = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
        if (together) {
            RemoteViews.RemoteCollectionItems.Builder items = new RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1);
            for (WidgetData.Row row : data.rows) items.addItem(row.number(), TodayWidgetService.row(context, data, row));
            views.setRemoteAdapter(R.id.widget_list, items.build());
        } else {
            views.setRemoteAdapter(R.id.widget_list, new Intent(context, TodayWidgetService.class));
        }
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);
        // Changeable, because each row adds what it is about. It can only go to this class.
        int changeable = together ? PendingIntent.FLAG_MUTABLE : 0;
        views.setPendingIntentTemplate(R.id.widget_list, PendingIntent.getBroadcast(context, 0,
            new Intent(context, TodayWidget.class).setAction(TICK), PendingIntent.FLAG_UPDATE_CURRENT | changeable));
        PendingIntent open = openNexus(context);
        views.setOnClickPendingIntent(R.id.widget_header, open);
        views.setOnClickPendingIntent(R.id.widget_empty, open);
        views.setViewVisibility(R.id.widget_count, data.rows.isEmpty() ? View.GONE : View.VISIBLE);

        manager.updateAppWidget(ids, views);
        if (!together) manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);

        // Soon after midnight, without waking the phone. Android's own half-hourly update is the fallback.
        long midnight = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
        context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, midnight + 1000, PendingIntent.getBroadcast(context, 1,
            new Intent(context, TodayWidget.class).setAction(NEW_DAY), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }
}
