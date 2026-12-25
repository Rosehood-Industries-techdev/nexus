package app.nexus.offline;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import com.capacitorjs.plugins.localnotifications.LocalNotification;
import com.capacitorjs.plugins.localnotifications.LocalNotificationManager;
import com.capacitorjs.plugins.localnotifications.NotificationStorage;
import com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher;
import com.getcapacitor.CapConfig;
import java.util.Collections;
import java.util.Date;

/** Something ticked on the widget must not remind the user later that day, and un-ticking it brings the reminder back. */
final class WidgetReminders {

    private WidgetReminders() {}

    /** The same number as reminderId() in js/logic/reminders.js. */
    private static int id(String itemId, String day) {
        int id = (int) (Math.abs((long) (itemId + "|" + day).hashCode()) % 2147483647L);
        return id == 0 ? 1 : id;
    }

    static void ticked(Context context, String itemId, String day, boolean on) {
        int id = id(itemId, day);
        if (on) {
            NotificationManagerCompat.from(context).cancel(id);
            int flags = PendingIntent.FLAG_NO_CREATE | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent waiting = PendingIntent.getBroadcast(context, id, new Intent(context, TimedNotificationPublisher.class), flags);
            if (waiting != null) {
                context.getSystemService(AlarmManager.class).cancel(waiting);
                waiting.cancel();
            }
            return;
        }
        // The plugin keeps what it was asked to show, for after a restart of the phone. Use that.
        NotificationStorage storage = new NotificationStorage(context);
        LocalNotification reminder = storage.getSavedNotification(String.valueOf(id));
        if (reminder == null || reminder.getSchedule() == null) return;
        Date at = reminder.getSchedule().getAt();
        if (at == null || !at.after(new Date())) return;
        new LocalNotificationManager(storage, null, context, CapConfig.loadDefault(context)).schedule(null, Collections.singletonList(reminder));
    }
}
