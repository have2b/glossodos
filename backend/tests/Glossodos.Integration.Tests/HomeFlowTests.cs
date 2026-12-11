using System.Net;
using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>
/// The gateway's aggregates (/api/shell, /api/home, /api/progress) over learner, catalog, progress and review.
/// Category=Integration: needs Docker.
/// </summary>
[Trait("Category", "Integration")]
public sealed class HomeFlowTests(AppFixture fixture)
{
    private const string Zone = "timezone=Asia/Ho_Chi_Minh";

    [Fact]
    public async Task ANewLearnerSeesAFreshDay()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);

        var home = await (await browser.GetAsync($"/api/home?{Zone}")).JsonAsync();
        Assert.Empty(home.GetProperty("missing").EnumerateArray());
        var greeting = home.GetProperty("greeting");
        Assert.StartsWith("Guten ", greeting.GetProperty("salutation").GetString());
        Assert.Equal("Linh", greeting.GetProperty("firstName").GetString());
        Assert.Equal("de-a1-hallo", home.GetProperty("nextStation").GetProperty("station").GetProperty("id").GetString());
        Assert.Equal(0, home.GetProperty("goal").GetProperty("xp").GetInt32());
        Assert.Equal(30, home.GetProperty("goal").GetProperty("target").GetInt32());
        Assert.Equal(0, home.GetProperty("review").GetProperty("due").GetInt32());
        var enrolled = Assert.Single(home.GetProperty("lines").GetProperty("enrolled").EnumerateArray());
        Assert.Equal("de-a1", enrolled.GetProperty("course").GetProperty("id").GetString());
        Assert.Equal(0, enrolled.GetProperty("percent").GetInt32());
        Assert.Equal(1, home.GetProperty("lines").GetProperty("more").GetProperty("count").GetInt32());

        // The word of the day goes into the deck once.
        var word = home.GetProperty("wordOfDay");
        Assert.False(word.GetProperty("inDeck").GetBoolean());
        var wordId = word.GetProperty("id").GetString();
        Assert.Equal(HttpStatusCode.Created, (await browser.PostAsync("/api/review/cards", new { wordId, courseId = "de-a1" })).StatusCode);
        var again = await (await browser.GetAsync($"/api/home?{Zone}")).JsonAsync();
        Assert.True(again.GetProperty("wordOfDay").GetProperty("inDeck").GetBoolean());

        var shell = await (await browser.GetAsync($"/api/shell?{Zone}")).JsonAsync();
        Assert.Equal("Linh Tran", shell.GetProperty("name").GetString());
        Assert.Equal(0, shell.GetProperty("streakDays").GetInt32());
        Assert.Equal(1, shell.GetProperty("reviewDue").GetInt32());
        Assert.Equal("A2", shell.GetProperty("nextLevel").GetProperty("level").GetString());
        Assert.Empty(shell.GetProperty("missing").EnumerateArray());

        var progress = await (await browser.GetAsync($"/api/progress?{Zone}")).JsonAsync();
        Assert.Empty(progress.GetProperty("missing").EnumerateArray());
        Assert.Equal(0, progress.GetProperty("tiles").GetProperty("streak").GetInt32());
        Assert.Equal(JsonValueKind.Null, progress.GetProperty("tiles").GetProperty("accuracy").ValueKind);
        Assert.Equal(0, progress.GetProperty("heatmap").GetProperty("activeDays").GetInt32());
        Assert.Equal(JsonValueKind.Null, progress.GetProperty("insight").ValueKind);
    }

    [Fact]
    public async Task ALessonAndAReviewMoveHomeAndProgress()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);
        // The same clock as the Zone the pages are read in, so the lesson lands on their "today".
        await Lessons.TakeAsync(fixture, browser, "de-a1-hallo", right: _ => true, utcOffsetMinutes: 7 * 60);

        // practice.lesson-completed reaches progress (XP, streak) and review (cards) on its own time.
        var home = await Lessons.EventuallyAsync(async () =>
        {
            var home = await (await browser.GetAsync($"/api/home?{Zone}")).JsonAsync();
            return home.GetProperty("goal").GetProperty("xp").GetInt32() > 0 && home.GetProperty("review").GetProperty("due").GetInt32() > 0
                ? home
                : null;
        }, "the lesson on Home");
        var lessonXp = home.GetProperty("goal").GetProperty("xp").GetInt32();
        Assert.Equal(8, home.GetProperty("review").GetProperty("new").GetInt32());
        Assert.Contains(home.GetProperty("week").EnumerateArray(), d => d.GetProperty("xp").GetInt32() == lessonXp);

        await Lessons.NowStationIsAsync(browser, "de-a1-ich-heisse");
        home = await (await browser.GetAsync($"/api/home?{Zone}")).JsonAsync();
        Assert.Equal("de-a1-ich-heisse", home.GetProperty("nextStation").GetProperty("station").GetProperty("id").GetString());
        Assert.True(home.GetProperty("lines").GetProperty("enrolled")[0].GetProperty("percent").GetInt32() > 0);

        // A review is worth 1 XP more.
        var card = (await (await browser.GetAsync("/api/review/queue")).JsonAsync())[0];
        var rated = await browser.PostAsync(
            $"/api/review/cards/{card.GetProperty("id").GetString()}/review", new { rating = 3, durationMs = 1500, reviewId = Guid.NewGuid() });
        Assert.Equal(HttpStatusCode.OK, rated.StatusCode);
        await Lessons.EventuallyAsync(async () =>
        {
            var shell = await (await browser.GetAsync($"/api/shell?{Zone}")).JsonAsync();
            var xp = (await (await browser.GetAsync($"/api/home?{Zone}")).JsonAsync()).GetProperty("goal").GetProperty("xp").GetInt32();
            return xp == lessonXp + 1 ? shell : null;
        }, "the review's XP");

        var shell = await (await browser.GetAsync($"/api/shell?{Zone}")).JsonAsync();
        Assert.Equal(1, shell.GetProperty("streakDays").GetInt32());
        Assert.Equal(7, shell.GetProperty("reviewDue").GetInt32());

        var progress = await (await browser.GetAsync($"/api/progress?range=month&{Zone}")).JsonAsync();
        Assert.Empty(progress.GetProperty("missing").EnumerateArray());
        var tiles = progress.GetProperty("tiles");
        Assert.Equal(1, tiles.GetProperty("streak").GetInt32());
        Assert.Equal(100, tiles.GetProperty("accuracy").GetDouble());
        Assert.InRange(progress.GetProperty("xp").GetProperty("days").GetArrayLength(), 28, 31);
        Assert.Equal(1, progress.GetProperty("heatmap").GetProperty("activeDays").GetInt32());
        var level = Assert.Single(progress.GetProperty("levels").EnumerateArray());
        Assert.True(level.GetProperty("percentToNext").GetInt32() > 0);
        Assert.Equal("de-a1", progress.GetProperty("skills").GetProperty("course").GetProperty("id").GetString());

        var line = await (await browser.GetAsync("/api/lines/de-a1")).JsonAsync();
        Assert.Empty(line.GetProperty("missing").EnumerateArray());
        Assert.Equal(JsonValueKind.Number, line.GetProperty("summary").GetProperty("seconds").ValueKind);
    }

    [Fact]
    public async Task TheAggregatesNeedASession()
    {
        using var anonymous = fixture.NewBrowser();
        foreach (var path in new[] { "/api/shell", "/api/home", "/api/progress" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(path)).StatusCode);
        }

        using var browser = await Lessons.EnrolledAsync(fixture);
        Assert.Equal(HttpStatusCode.BadRequest, (await browser.GetAsync("/api/progress?range=year")).StatusCode);
    }
}
