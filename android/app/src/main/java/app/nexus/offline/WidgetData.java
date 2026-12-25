package app.nexus.offline;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the widget shows: the list Nexus sent last (js/logic/widget.js), with the ticks made on the widget since then on top.
 * The ticks are kept until Nexus says they are in its own data, so none is lost while Nexus is closed.
 * Days are YYYY-MM-DD, so they can be compared as text.
 */
final class WidgetData {

    static final class Row {
        String kind;
        String id;
        String name;
        String note;
        String color;
        boolean done;
        /** The day a reminder for this row would be for. */
        String reminderDay;

        long number() {
            return (kind + id).hashCode();
        }
    }

    static final class View {
        final List<Row> rows = new ArrayList<>();
        final String day = today();
        String theme = "system";
        boolean empty = true;
        boolean locked;
    }

    private WidgetData() {}

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    static String today() {
        return LocalDate.now().toString();
    }

    static synchronized JSONArray ticks(Context context) {
        try {
            return new JSONArray(store(context).getString("ticks", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static synchronized void save(Context context, String data, int applied) {
        JSONArray kept = new JSONArray();
        JSONArray ticks = ticks(context);
        for (int i = 0; i < ticks.length(); i++) {
            JSONObject tick = ticks.optJSONObject(i);
            if (tick != null && tick.optInt("seq") > applied) kept.put(tick);
        }
        store(context).edit().putString("data", data).putString("ticks", kept.toString()).commit();
    }

    static synchronized void tick(Context context, String kind, String id, String day, boolean on) {
        try {
            int seq = store(context).getInt("seq", 0) + 1;
            JSONArray next = new JSONArray();
            JSONArray ticks = ticks(context);
            for (int i = 0; i < ticks.length(); i++) {
                JSONObject old = ticks.getJSONObject(i);
                // Ticking and un-ticking the same thing on the same day: only the last one counts.
                if (!(old.getString("kind").equals(kind) && old.getString("id").equals(id) && old.getString("day").equals(day))) next.put(old);
            }
            next.put(new JSONObject().put("seq", seq).put("kind", kind).put("id", id).put("day", day).put("on", on).put("at", Instant.now().toString()));
            store(context).edit().putInt("seq", seq).putString("ticks", next.toString()).commit();
        } catch (JSONException e) {
            // Cannot happen with the values above.
        }
    }

    static synchronized View view(Context context) {
        View view = new View();
        String saved = store(context).getString("data", null);
        if (saved == null) return view;
        try {
            JSONObject data = new JSONObject(saved);
            view.theme = data.optString("theme", "system");
            view.locked = data.optBoolean("locked");
            view.empty = false;
            if (view.locked) return view;
            // "kind id" -> day -> on or off
            Map<String, Map<String, Boolean>> ticked = new HashMap<>();
            JSONArray ticks = ticks(context);
            for (int i = 0; i < ticks.length(); i++) {
                JSONObject tick = ticks.getJSONObject(i);
                ticked.computeIfAbsent(tick.getString("kind") + " " + tick.getString("id"), k -> new HashMap<>()).put(tick.getString("day"), tick.getBoolean("on"));
            }
            String today = view.day;
            JSONArray habits = data.optJSONArray("habits");
            for (int i = 0; habits != null && i < habits.length(); i++) {
                JSONObject habit = habits.getJSONObject(i);
                Row row = habit(habit, ticked.get("habit " + habit.getString("id")), today);
                if (row != null) view.rows.add(row);
            }
            JSONArray tasks = data.optJSONArray("tasks");
            for (int i = 0; tasks != null && i < tasks.length(); i++) {
                JSONObject task = tasks.getJSONObject(i);
                Row row = task(task, ticked.get("task " + task.getString("id")), today);
                if (row == null) continue;
                row.color = data.optString("accent", "#8b5cf6");
                view.rows.add(row);
            }
        } catch (JSONException e) {
            view.empty = true;
        }
        return view;
    }

    private static Row row(String kind, JSONObject item) throws JSONException {
        Row row = new Row();
        row.kind = kind;
        row.id = item.getString("id");
        row.name = item.optString("name");
        return row;
    }

    private static Row habit(JSONObject habit, Map<String, Boolean> ticks, String today) throws JSONException {
        Map<String, Boolean> days = new HashMap<>();
        JSONArray done = habit.getJSONArray("done");
        for (int i = 0; i < done.length(); i++) days.put(done.getString(i), true);
        if (ticks != null) days.putAll(ticks);

        Row row = row("habit", habit);
        row.color = habit.optString("color");
        row.done = Boolean.TRUE.equals(days.get(today));
        row.reminderDay = today;
        int target = habit.optInt("weekly");
        if (target == 0) {
            row.note = "Every day";
            return row;
        }
        LocalDate monday = LocalDate.parse(today).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        int count = 0;
        for (int i = 0; i < 7; i++) if (Boolean.TRUE.equals(days.get(monday.plusDays(i).toString()))) count++;
        if (!row.done && count >= target) return null; // enough for this week
        row.note = count + " of " + target + " this week";
        return row;
    }

    private static Row task(JSONObject task, Map<String, Boolean> ticks, String today) throws JSONException {
        String doneDay = task.optString("done", "");
        if (ticks != null) {
            if (Boolean.FALSE.equals(ticks.get(doneDay))) doneDay = "";
            for (Map.Entry<String, Boolean> tick : ticks.entrySet()) if (tick.getValue() && tick.getKey().compareTo(doneDay) > 0) doneDay = tick.getKey();
        }
        Row row = row("task", task);
        String due = task.getString("due");
        row.done = doneDay.equals(today);
        if (!doneDay.isEmpty() && !row.done) {
            // Done on an earlier day. A repeating task comes back on its next date.
            due = null;
            JSONArray later = task.getJSONArray("later");
            for (int i = 0; due == null && i < later.length(); i++) if (later.getString(i).compareTo(doneDay) > 0) due = later.getString(i);
            if (due == null) return null;
        }
        if (!row.done && due.compareTo(today) > 0) return null;
        row.reminderDay = due;
        row.note = !row.done && due.compareTo(today) < 0 ? "Task · overdue" : "Task";
        return row;
    }
}
