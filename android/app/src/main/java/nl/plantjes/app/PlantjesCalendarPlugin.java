package nl.plantjes.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.CalendarContract;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Hands a care event draft to the device's calendar app with ACTION_INSERT.
 * Plantjes never reads or writes the calendar provider, so no READ_CALENDAR or
 * WRITE_CALENDAR permission is requested; the calendar app owns the write.
 */
@CapacitorPlugin(name = "PlantjesCalendar")
public class PlantjesCalendarPlugin extends Plugin {
    private static final int DAY_MS = 24 * 60 * 60 * 1000;
    private static final int MAX_TITLE_LENGTH = 200;
    private static final int MAX_DESCRIPTION_LENGTH = 1000;

    @PluginMethod
    public void addCareEvent(PluginCall call) {
        String title = call.getString("title", "");
        String description = call.getString("description", "");
        Double start = call.getDouble("startUtcMillis");
        Double end = call.getDouble("endUtcMillis");

        if (title.isEmpty() || title.length() > MAX_TITLE_LENGTH
            || description.length() > MAX_DESCRIPTION_LENGTH
            || start == null || end == null
            || !Double.isFinite(start) || !Double.isFinite(end)
            || start.longValue() <= 0
            || end.longValue() - start.longValue() != DAY_MS
        ) {
            call.reject("Invalid calendar event");
            return;
        }

        // Android all-day events use UTC midnight start and exclusive next-day
        // midnight end, so the day stays fixed across device time-zone changes.
        Intent intent = new Intent(Intent.ACTION_INSERT)
            .setData(CalendarContract.Events.CONTENT_URI)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(CalendarContract.Events.TITLE, title)
            .putExtra(CalendarContract.Events.DESCRIPTION, description)
            .putExtra(CalendarContract.Events.ALL_DAY, true)
            .putExtra(CalendarContract.Events.EVENT_TIMEZONE, "UTC")
            .putExtra(CalendarContract.Events.DTSTART, start.longValue())
            .putExtra(CalendarContract.Events.DTEND, end.longValue());

        JSObject result = new JSObject();
        try {
            getContext().startActivity(intent);
            result.put("opened", true);
        } catch (ActivityNotFoundException | SecurityException error) {
            // No calendar app, or the launch was blocked: the care flow continues.
            result.put("opened", false);
        }
        call.resolve(result);
    }
}
