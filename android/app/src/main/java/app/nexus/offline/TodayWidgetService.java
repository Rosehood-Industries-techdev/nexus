package app.nexus.offline;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Paint;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

/** Builds the widget's rows, and hands them over one by one on Android 11 and older. */
public class TodayWidgetService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Rows(getApplicationContext());
    }

    static RemoteViews row(Context context, WidgetData.View data, WidgetData.Row row) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row);
        views.setTextViewText(R.id.widget_row_name, row.name);
        views.setTextViewText(R.id.widget_row_note, row.note);
        views.setInt(R.id.widget_row_name, "setPaintFlags", Paint.ANTI_ALIAS_FLAG | (row.done ? Paint.STRIKE_THRU_TEXT_FLAG : 0));
        views.setImageViewResource(R.id.widget_row_tick, row.done ? R.drawable.ic_widget_done : R.drawable.ic_widget_todo);
        views.setInt(R.id.widget_row_tick, "setColorFilter", color(row.color));
        views.setContentDescription(R.id.widget_row_tick, context.getString(row.done ? R.string.widget_done : R.string.widget_todo));
        WidgetColors colors = WidgetColors.of(context, data.theme);
        if (colors != null) {
            views.setTextColor(R.id.widget_row_name, colors.text);
            views.setTextColor(R.id.widget_row_note, colors.muted);
        }
        views.setOnClickFillInIntent(R.id.widget_row, TodayWidget.tick(row, data.day));
        return views;
    }

    private static int color(String hex) {
        try {
            return Color.parseColor(hex);
        } catch (IllegalArgumentException e) {
            return 0xFF8B5CF6;
        }
    }

    private static final class Rows implements RemoteViewsFactory {

        private final Context context;
        private WidgetData.View data = new WidgetData.View();

        Rows(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            data = WidgetData.view(context);
        }

        @Override
        public void onDestroy() {}

        @Override
        public int getCount() {
            return data.rows.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            return position < data.rows.size() ? row(context, data, data.rows.get(position)) : new RemoteViews(context.getPackageName(), R.layout.widget_row);
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position < data.rows.size() ? data.rows.get(position).number() : position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
