using Gateway.Aggregates;
using Gateway.Lines;

namespace Glossodos.Gateway.Tests;

public sealed class AggregatesTests
{
    private static readonly CatalogCourseInfo Course = new("de-a1", "Deutsch", "A1", "A2", "A1", "orange", "de", 2, 6);

    private static readonly CatalogCourseInfo English = new("en-b1", "English", "B1", "B2", "B1", "teal", "en", 1, 3);

    private static readonly CatalogMap Map = new(
        new CatalogCourse("de-a1", "Deutsch", "A1", "A2", "A1", "orange", "de"),
        [
            new CatalogZone("z1", 1, "Erste Schritte",
            [
                new CatalogStation("s1", 1, "Hallo!", "Greetings", 5, 8, false),
                new CatalogStation("s2", 2, "Zahlen", "Numbers", 6, 10, false),
                new CatalogStation("s3", 3, "Prüfung 1", "Zone 1 test", 12, 0, true),
            ]),
            new CatalogZone("z2", 2, "Im Café",
            [
                new CatalogStation("s4", 1, "Kaffee", "Coffee", 7, 9, false),
                new CatalogStation("s5", 2, "Bezahlen", "Paying", 7, 8, false),
                new CatalogStation("s6", 3, "Prüfung 2", "Zone 2 test", 12, 0, true),
            ]),
        ]);

    private static readonly LearnerEnrollment Enrollment = new("de-a1", "s2", "active", DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);

    private static LearnerStates States(string current, int done) =>
        new("de-a1", "active", current, [], new LearnerSummary(done, 6, 0, 2, 6 - done));

    private static readonly LearnerMe Me = new(Guid.NewGuid(), "GL-0001", "Linh Tran", "vi", "en", DateTimeOffset.UnixEpoch);

    private static readonly DateOnly Today = new(2026, 12, 11);

    private static readonly ProgressSummary Summary = new(
        4, 9, 20, 30, false, [new ProgressWeekDay(Today, "today")], 540, 3600, new DateOnly(2026, 11, 1), Today);

    private static readonly ReviewSummary Review = new(12, 5, 40, 7, 6, null);

    private static readonly CatalogWordOfTheDay Word = new(
        Today,
        new CatalogWord("de-kaffee", "de", "Kaffee", "der", "noun", "ˈkafe", null, [new CatalogWordForm("plural", "Kaffees")],
            "coffee", new CatalogWordExample("Ich trinke Kaffee.", "I drink coffee.")));

    [Theory]
    [InlineData("Linh Tran", "Linh")]
    [InlineData("  Mai ", "Mai")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void TheFirstNameIsTheFirstWord(string? name, string first) => Assert.Equal(first, Compose.FirstName(name));

    [Theory]
    [InlineData("de", 7, "Guten Morgen")]
    [InlineData("de", 14, "Guten Tag")]
    [InlineData("de", 21, "Guten Abend")]
    [InlineData("de", 2, "Guten Abend")]
    [InlineData("en", 11, "Good morning")]
    [InlineData("en", 12, "Good afternoon")]
    [InlineData("xx", 19, "Good evening")]
    public void TheSalutationFollowsTheLocalHour(string language, int hour, string salutation) =>
        Assert.Equal(salutation, Compose.Salutation(language, hour));

    [Fact]
    public void LocalTimeUsesTheLearnersTimezone()
    {
        var now = new DateTimeOffset(2026, 12, 11, 23, 30, 0, TimeSpan.Zero);

        Assert.Equal(6, Compose.LocalNow(now, "Asia/Ho_Chi_Minh").Hour);
        Assert.Equal(23, Compose.LocalNow(now, "Not/AZone").Hour);
        Assert.Equal(23, Compose.LocalNow(now, null).Hour);
    }

    [Fact]
    public void TheNextStationShowsTheTrackAroundIt()
    {
        var next = Compose.NextStationOf(new EnrolledLine(Enrollment, Course, Map, States("s4", 3)))!;

        Assert.Equal("s4", next.Station.Id);
        Assert.Equal(2, next.Zone);
        Assert.Equal("Coffee", next.Station.Translation);
        Assert.Equal(["s2", "s3", "s4", "s5", "s6"], next.Track.Select(t => t.Id));
        Assert.Equal(2, next.Current);
        Assert.Equal(new Interchange("Prüfung 2", 2), next.Interchange);
    }

    [Fact]
    public void AtTheStartTheTrackBeginsAtTheFirstStop()
    {
        var next = Compose.NextStationOf(new EnrolledLine(Enrollment, Course, Map, States("s1", 0)))!;

        Assert.Equal(0, next.Current);
        Assert.Equal(["s1", "s2", "s3"], next.Track.Select(t => t.Id));
        Assert.Equal(2, next.Interchange?.Stops);
    }

    [Fact]
    public void WithoutLearnerStatesTheEnrollmentSaysWhereYouAre()
    {
        var next = Compose.NextStationOf(new EnrolledLine(Enrollment, Course, Map, null))!;

        Assert.Equal("s2", next.Station.Id);
    }

    [Fact]
    public void WithoutTheMapThereIsNoNextStation() =>
        Assert.Null(Compose.NextStationOf(new EnrolledLine(Enrollment, Course, null, States("s2", 1))));

    [Fact]
    public void TheShellTakesWhatItCanGet()
    {
        var full = Compose.Shell(
            "Session Name", Me, Summary, Review, new EnrolledLine(Enrollment, Course, null, States("s2", 1)),
            [new AchievementsTicket("first-station", "train-front", 1, true, DateTimeOffset.UnixEpoch)], []);

        Assert.Equal("Linh Tran", full.Name);
        Assert.Equal(4, full.StreakDays);
        Assert.Equal(17, full.ReviewDue);
        Assert.Equal(new NextLevel("A2", 5, new CourseRef("de-a1", "Deutsch", "A1", "orange")), full.NextLevel);
        Assert.Equal([new NewTicket("first-station", "train-front")], full.NewTickets);

        var bare = Compose.Shell("Session Name", null, null, null, null, null, ["learner", "progress", "review"]);

        Assert.Equal("Session Name", bare.Name);
        Assert.Null(bare.StreakDays);
        Assert.Null(bare.ReviewDue);
        Assert.Null(bare.NextLevel);
        Assert.Null(bare.NewTickets);
        Assert.Equal(["learner", "progress", "review"], bare.Missing);
    }

    private static readonly LearnerSettings Settings = new(50, true, "19:30", "Asia/Ho_Chi_Minh", 10, "vi", true, false, true);

    [Fact]
    public void TheProfileGathersEveryService()
    {
        var english = new LearnerEnrollment("en-b1", "e1", "active", DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);
        var tickets = new AchievementsTickets(
            [
                new AchievementsTicket("first-station", "train-front", 1, true, DateTimeOffset.UnixEpoch),
                new AchievementsTicket("terminus", "flag", 1, false, null),
            ],
            1,
            12);
        var profile = Compose.Profile(
            "Session Name",
            Me with { Since = new DateTimeOffset(2026, 3, 1, 23, 0, 0, TimeSpan.Zero) },
            new IdentityMe(Me.UserId, "Linh Tran", "linh@example.com", "en", "vi"),
            [english, Enrollment, new LearnerEnrollment("gone", "x", "active", DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)],
            [Course, English],
            [States("s2", 1) with { Summary = new LearnerSummary(1, 6, 1, 2, 5) }, States("e1", 0) with { Summary = new LearnerSummary(3, 3, 1, 1, 0) }],
            Summary,
            tickets,
            Settings,
            new IdentityMethods(true, [new IdentityPasskey("AAAA", "Laptop", DateTimeOffset.UnixEpoch)]),
            new NotificationsReminders(true, [
                new NotificationsReminder(new DateOnly(2026, 12, 11), new DateTimeOffset(2026, 12, 11, 12, 0, 0, TimeSpan.Zero)),
                new NotificationsReminder(new DateOnly(2026, 12, 12), new DateTimeOffset(2026, 12, 12, 12, 0, 0, TimeSpan.Zero)),
            ]),
            []);

        Assert.Equal("Linh Tran", profile.Name);
        Assert.Equal("linh@example.com", profile.Email);
        Assert.Equal("vi", profile.NativeLanguage);
        Assert.Equal(new PassView("GL-0001", new DateOnly(2026, 3, 1)), profile.Pass);
        Assert.Equal(["en-b1", "de-a1"], profile.Courses!.Select(c => c.Id));
        Assert.Equal(new ProfileStats(4, 2, 540), profile.Stats);
        Assert.Equal(1, profile.Tickets!.Earned);
        Assert.Equal(12, profile.Tickets.Total);
        Assert.Equal(["first-station", "terminus"], profile.Tickets.Items.Select(t => t.Code));
        Assert.Null(profile.Tickets.Items[1].EarnedAt);
        Assert.Same(Settings, profile.Settings);
        Assert.True(profile.SignInMethods!.Password);
        Assert.Equal("Laptop", Assert.Single(profile.SignInMethods.Passkeys).Name);
        Assert.Equal(new DateTimeOffset(2026, 12, 11, 12, 0, 0, TimeSpan.Zero), profile.NextReminder);
    }

    [Fact]
    public void TheProfileShowsWhatItHasWhenServicesAreMissing()
    {
        var profile = Compose.Profile(
            "Session Name", null, null, [Enrollment], [Course], [null], null, null, null, null, null,
            ["achievements", "identity", "learner", "notifications", "progress"]);

        Assert.Equal("Session Name", profile.Name);
        Assert.Null(profile.Email);
        Assert.Null(profile.Pass);
        Assert.Equal(["de-a1"], profile.Courses!.Select(c => c.Id));
        Assert.Equal(new ProfileStats(null, null, null), profile.Stats);
        Assert.Null(profile.Tickets);
        Assert.Null(profile.Settings);
        Assert.Null(profile.SignInMethods);
        Assert.Null(profile.NextReminder);
        Assert.Equal(["achievements", "identity", "learner", "notifications", "progress"], profile.Missing);
    }

    [Fact]
    public void HomeBringsTheDayTogether()
    {
        var lines = new[] { new EnrolledLine(Enrollment, Course, Map, States("s2", 1)) };
        var now = new DateTimeOffset(2026, 12, 11, 8, 0, 0, TimeSpan.Zero);

        var home = Compose.Home(now, null, Me, lines, [Course, English], Summary, new ProgressXp(30, []), Review, Word, true, []);

        Assert.Equal(new Greeting(Today, "Guten Morgen", "Linh", new Motivation("interchangeSoon", 1)), home.Greeting);
        Assert.Equal("s2", home.NextStation?.Station.Id);
        Assert.Equal(new DailyGoal(20, 30, Summary.Week), home.Goal);
        Assert.Equal(new ReviewDue(17, 12, 5, 6), home.Review);
        Assert.Equal("Kaffee", home.WordOfDay?.Word);
        Assert.Equal("Deutsch", home.WordOfDay?.Course?.Name);
        Assert.True(home.WordOfDay?.InDeck);
        var enrolled = Assert.Single(home.Lines!.Enrolled);
        Assert.Equal(new EnrolledCourse(new CourseRef("de-a1", "Deutsch", "A1", "orange"), 2, 6, "Zahlen", 17), enrolled);
        Assert.Equal(["English B1"], home.Lines.More.Examples);
        Assert.Equal(1, home.Lines.More.Count);
        Assert.Empty(home.Missing);
    }

    [Fact]
    public void HomeWithoutProgressAndReviewStillGreets()
    {
        var lines = new[] { new EnrolledLine(Enrollment, Course, Map, States("s5", 4)) };
        var now = new DateTimeOffset(2026, 12, 11, 20, 0, 0, TimeSpan.Zero);

        var home = Compose.Home(now, "Linh", null, lines, [Course], null, null, null, null, null, ["progress", "review"]);

        Assert.Equal("Guten Abend", home.Greeting.Salutation);
        Assert.Equal("Linh", home.Greeting.FirstName);
        Assert.Equal(DateOnly.FromDateTime(now.DateTime), home.Greeting.Date);
        Assert.Equal(new Motivation("interchangeSoon", 1), home.Greeting.Motivation);
        Assert.NotNull(home.NextStation);
        Assert.Null(home.Goal);
        Assert.Null(home.Review);
        Assert.Null(home.Week);
        Assert.Null(home.WordOfDay);
        Assert.Equal(["progress", "review"], home.Missing);
    }

    [Fact]
    public void FarFromAnExamTheMotivationIsTheStreak()
    {
        var home = Compose.Home(DateTimeOffset.UnixEpoch, null, Me, null, null, null, null, null, null, null, ["learner"]);

        Assert.Equal(new Motivation("keepStreak", null), home.Greeting.Motivation);
        Assert.Equal("Good evening", home.Greeting.Salutation);
        Assert.Null(home.NextStation);
        Assert.Null(home.Lines);
    }

    [Fact]
    public void ProgressFillsTheTilesFromSeveralServices()
    {
        var lines = new[] { new EnrolledLine(Enrollment, Course, null, States("s4", 3)) };
        var skills = new ProgressSkills("de-a1", new Dictionary<string, int?>
        {
            ["listening"] = 80,
            ["reading"] = 72,
            ["speaking"] = null,
            ["writing"] = 55,
        });

        var progress = Compose.Progress(
            Summary, new ProgressXp(30, []), new ProgressHeatmap(12, [], 3), new ProgressAccuracy(82.5, 80, 120), Review, lines, skills, []);

        Assert.Equal(new Tiles(4, 9, 40, 7, 3600, new DateOnly(2026, 11, 1), 82.5, 2.5), progress.Tiles);
        Assert.Equal(new LevelLine(new CourseRef("de-a1", "Deutsch", "A1", "orange"), "A1", "A2", 50), Assert.Single(progress.Levels!));
        Assert.Equal("de-a1", progress.Skills?.Course.Id);
        Assert.Equal(new Insight("slowestSkill", "writing"), progress.Insight);
    }

    [Fact]
    public void ProgressWithoutItsServiceKeepsTheOtherParts()
    {
        var progress = Compose.Progress(null, null, null, null, Review, null, null, ["learner", "progress"]);

        Assert.Equal(40, progress.Tiles.Words);
        Assert.Null(progress.Tiles.Streak);
        Assert.Null(progress.Tiles.Accuracy);
        Assert.Null(progress.Tiles.AccuracyChange);
        Assert.Null(progress.Xp);
        Assert.Null(progress.Levels);
        Assert.Null(progress.Skills);
        Assert.Null(progress.Insight);
    }

    [Fact]
    public void NoInsightUntilSkillsDiffer()
    {
        var lines = new[] { new EnrolledLine(Enrollment, Course, null, null) };
        var even = new ProgressSkills("de-a1", new Dictionary<string, int?> { ["listening"] = 70, ["reading"] = 72, ["writing"] = null });

        Assert.Null(Compose.Progress(null, null, null, null, null, lines, even, []).Insight);
    }
}
