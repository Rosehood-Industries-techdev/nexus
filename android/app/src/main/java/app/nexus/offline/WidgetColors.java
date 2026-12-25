package app.nexus.offline;

import android.content.Context;

/** The widget follows the theme chosen in Nexus. For "System" the layouts' own colours do that, as they change with the phone. */
final class WidgetColors {

    final int background;
    final int button;
    final int text;
    final int muted;

    private WidgetColors(Context context, int background, int button, int text, int muted) {
        this.background = background;
        this.button = button;
        this.text = context.getColor(text);
        this.muted = context.getColor(muted);
    }

    static WidgetColors of(Context context, String theme) {
        if ("dark".equals(theme)) return new WidgetColors(context, R.drawable.widget_background_dark, R.drawable.widget_button_dark, R.color.widget_text_dark, R.color.widget_muted_dark);
        if ("light".equals(theme)) return new WidgetColors(context, R.drawable.widget_background_light, R.drawable.widget_button_light, R.color.widget_text_light, R.color.widget_muted_light);
        return null;
    }
}
