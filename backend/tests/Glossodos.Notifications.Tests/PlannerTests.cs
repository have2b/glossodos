using Notifications.Reminders;

namespace Glossodos.Notifications.Tests;

public sealed class PlannerTests
{
    private static readonly ReminderPrefs Evening = new(true, new TimeOnly(19, 0), "Asia/Ho_Chi_Minh");

    private static DateTimeOffset Utc(int month, int day, int hour, int minute = 0) => new(2026, month, day, hour, minute, 0, TimeSpan.Zero);

    [Fact]
    public void OneReminderADayAtTheLocalTime()
    {
        // 10:00 in Ho Chi Minh City (UTC+7).
        var plan = ReminderPlanner.Plan(Evening, lastActive: null, Utc(12, 11, 3));

        Assert.Equal(ReminderPlanner.DaysAhead, plan.Count);
        Assert.Equal(new DateOnly(2026, 12, 11), plan[0].Date);
        Assert.Equal(Utc(12, 11, 12), plan[0].SendAt);
        Assert.Equal(Utc(12, 13, 12), plan[^1].SendAt);
    }

    [Fact]
    public void TodayIsLeftOutOncePractisedOrPast()
    {
        var practised = ReminderPlanner.Plan(Evening, new DateOnly(2026, 12, 11), Utc(12, 11, 3));
        Assert.Equal(new DateOnly(2026, 12, 12), practised[0].Date);

        // 18:58 local: two minutes is too close to hand to the provider.
        var late = ReminderPlanner.Plan(Evening, null, Utc(12, 11, 11, 58));
        Assert.Equal(new DateOnly(2026, 12, 12), late[0].Date);
    }

    [Fact]
    public void TheLocalDayDecidesWhatTodayIs()
    {
        // 23:30 UTC on the 11th is already the 12th in Ho Chi Minh City.
        var plan = ReminderPlanner.Plan(Evening, new DateOnly(2026, 12, 12), Utc(12, 11, 23, 30));
        Assert.Equal(new DateOnly(2026, 12, 13), plan[0].Date);
    }

    [Fact]
    public void NothingWhenOffOrTheZoneIsUnknown()
    {
        Assert.Empty(ReminderPlanner.Plan(Evening with { Enabled = false }, null, Utc(12, 11, 3)));
        Assert.Empty(ReminderPlanner.Plan(Evening with { Timezone = "Mars/Olympus" }, null, Utc(12, 11, 3)));
    }

    [Fact]
    public void ASkippedSpringTimeMovesForward()
    {
        var berlin = ReminderPlanner.Zone("Europe/Berlin")!;
        // 29 March 2026: 02:00 jumps to 03:00, so 02:30 doesn't exist; 03:30 CEST is 01:30 UTC.
        Assert.Equal(Utc(3, 29, 1, 30), ReminderPlanner.ToUtc(new DateTime(2026, 3, 29, 2, 30, 0), berlin));
    }

    [Fact]
    public void ARepeatedAutumnTimeTakesTheFirst()
    {
        var berlin = ReminderPlanner.Zone("Europe/Berlin")!;
        // 25 October 2026: 02:30 happens twice; the first is still CEST (UTC+2).
        Assert.Equal(Utc(10, 25, 0, 30), ReminderPlanner.ToUtc(new DateTime(2026, 10, 25, 2, 30, 0), berlin));
        // An ordinary evening in winter is CET (UTC+1).
        Assert.Equal(Utc(12, 11, 18), ReminderPlanner.ToUtc(new DateTime(2026, 12, 11, 19, 0, 0), berlin));
    }

    [Theory]
    [InlineData("vi", "Chuyến tàu hôm nay đang chờ bạn", "/vi/practice")]
    [InlineData("de", "Dein Zug für heute wartet", "/de/practice")]
    [InlineData("fr", "Today's train is waiting", "/en/practice")]
    public void TheEmailIsInTheLearnersLanguage(string language, string subject, string link)
    {
        var mail = ReminderMail.Compose(language, "<Linh>", "https://app.example/");

        Assert.Equal(subject, mail.Subject);
        Assert.Contains($"https://app.example{link}", mail.Html);
        Assert.Contains("&lt;Linh&gt;", mail.Html);
        Assert.DoesNotContain("<Linh>", mail.Html);
        Assert.Contains("<Linh>", mail.Text);
    }
}
