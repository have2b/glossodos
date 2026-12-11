namespace Notifications.Reminders;

/// <summary>A learner's reminder settings, as notifications keeps them.</summary>
public sealed record ReminderPrefs(bool Enabled, TimeOnly Time, string Timezone);

/// <summary>One reminder to send: for the learner's local <paramref name="Date"/>, at <paramref name="SendAt"/>.</summary>
public sealed record PlannedReminder(DateOnly Date, DateTimeOffset SendAt);

/// <summary>
/// Which reminders should be scheduled now (pure, so it is unit-tested). One a day at the learner's
/// reminder time in their time zone, for today and the next days up to <see cref="DaysAhead"/>, except a
/// day they have already practised, or one whose time has passed (or is about to: Brevo needs a moment).
/// </summary>
public static class ReminderPlanner
{
    /// <summary>
    /// How many days ahead reminders are scheduled. The service sleeps when nobody uses the app, so the
    /// coming days must already be with Brevo; Brevo documents no limit, so this stays small.
    /// </summary>
    public const int DaysAhead = 3;

    /// <summary>A reminder due sooner than this isn't scheduled any more.</summary>
    public static readonly TimeSpan MinLead = TimeSpan.FromMinutes(5);

    public static IReadOnlyList<PlannedReminder> Plan(ReminderPrefs prefs, DateOnly? lastActive, DateTimeOffset now, int days = DaysAhead)
    {
        if (!prefs.Enabled || Zone(prefs.Timezone) is not { } zone)
        {
            return [];
        }

        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime);
        var plan = new List<PlannedReminder>(days);
        for (var i = 0; i < days; i++)
        {
            var date = today.AddDays(i);
            if (date == lastActive)
            {
                continue;
            }

            var sendAt = ToUtc(date.ToDateTime(prefs.Time), zone);
            if (sendAt - now >= MinLead)
            {
                plan.Add(new PlannedReminder(date, sendAt));
            }
        }

        return plan;
    }

    /// <summary>
    /// A local wall-clock time as an instant. A time skipped by a DST jump (02:30 on a spring-forward night)
    /// moves forward by the gap; a time that happens twice takes the first.
    /// </summary>
    public static DateTimeOffset ToUtc(DateTime local, TimeZoneInfo zone)
    {
        local = DateTime.SpecifyKind(local, DateTimeKind.Unspecified);
        if (zone.IsInvalidTime(local))
        {
            // The clock jumped by the difference between the offsets on either side of the gap.
            var gap = zone.GetUtcOffset(local.AddHours(3)) - zone.GetUtcOffset(local.AddHours(-3));
            local = local.Add(gap.Duration());
        }

        var offset = zone.IsAmbiguousTime(local)
            ? zone.GetAmbiguousTimeOffsets(local).Max()
            : zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset).ToUniversalTime();
    }

    public static TimeZoneInfo? Zone(string id) =>
        TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : null;
}
