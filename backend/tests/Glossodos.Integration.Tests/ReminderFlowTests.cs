using System.Globalization;
using System.Net;
using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>
/// Notifications schedules reminder emails from learner's settings and drops a day once progress reports
/// XP on it. Category=Integration: needs Docker.
/// </summary>
[Trait("Category", "Integration")]
public sealed class ReminderFlowTests(AppFixture fixture)
{
    [Fact]
    public async Task RemindersFollowTheSettingsAndAPractisedDayLosesItsOwn()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);
        var off = await (await browser.GetAsync("/api/notifications/me/reminders")).JsonAsync();
        Assert.False(off.GetProperty("enabled").GetBoolean());
        Assert.Equal(0, off.GetProperty("next").GetArrayLength());

        // A fixed-offset zone where it is about 10:00 now, so a 20:00 reminder is still ahead today.
        var (zone, today) = MorningZone(DateTimeOffset.UtcNow);
        var patch = new { reminderEnabled = true, reminderTime = "20:00", timezone = zone };
        Assert.Equal(HttpStatusCode.OK, (await browser.SendAsync(HttpMethod.Patch, "/api/learner/me/settings", patch)).StatusCode);

        var scheduled = await Lessons.EventuallyAsync(async () =>
        {
            var reminders = await (await browser.GetAsync("/api/notifications/me/reminders")).JsonAsync();
            return reminders.GetProperty("next").GetArrayLength() == 3 ? reminders : null;
        }, "three reminders");
        Assert.True(scheduled.GetProperty("enabled").GetBoolean());
        Assert.Equal(today, Dates(scheduled)[0]);

        // XP today: progress.daily-xp-changed takes today's reminder back.
        await Lessons.TakeAsync(fixture, browser, "de-a1-hallo", right: _ => true);
        var after = await Lessons.EventuallyAsync(async () =>
        {
            var reminders = await (await browser.GetAsync("/api/notifications/me/reminders")).JsonAsync();
            return Dates(reminders) is [var first, ..] && first != today ? reminders : null;
        }, "today's reminder cancelled");
        Assert.Equal([today.AddDays(1), today.AddDays(2)], Dates(after));

        Assert.Equal(HttpStatusCode.OK, (await browser.SendAsync(HttpMethod.Patch, "/api/learner/me/settings", new { reminderEnabled = false })).StatusCode);
        await Lessons.EventuallyAsync(async () =>
        {
            var reminders = await (await browser.GetAsync("/api/notifications/me/reminders")).JsonAsync();
            return reminders.GetProperty("next").GetArrayLength() == 0 ? reminders : null;
        }, "reminders cancelled");
    }

    [Fact]
    public async Task RemindersNeedASignedInUser()
    {
        using var anonymous = fixture.NewBrowser();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/notifications/me/reminders")).StatusCode);
    }

    private static DateOnly[] Dates(JsonElement reminders) =>
        reminders.GetProperty("next").EnumerateArray()
            .Select(r => DateOnly.Parse(r.GetProperty("date").GetString()!, CultureInfo.InvariantCulture))
            .ToArray();

    /// <summary>An <c>Etc/GMT±n</c> zone (whose sign is inverted) where the local hour is about 10, and its date.</summary>
    private static (string Zone, DateOnly Today) MorningZone(DateTimeOffset now)
    {
        var offset = 10 - now.UtcDateTime.Hour;
        offset = offset < -12 ? offset + 24 : offset;
        var zone = offset switch
        {
            0 => "Etc/UTC",
            > 0 => $"Etc/GMT-{offset}",
            _ => $"Etc/GMT+{-offset}",
        };
        return (zone, DateOnly.FromDateTime(now.UtcDateTime.AddHours(offset)));
    }
}
