using System.Net;
using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>
/// Flashcards through the gateway: a finished lesson becomes cards, ratings reschedule them.
/// Category=Integration: needs Docker.
/// </summary>
[Trait("Category", "Integration")]
public sealed class ReviewFlowTests(AppFixture fixture)
{
    [Fact]
    public async Task AFinishedLessonBecomesCardsWithIntervals()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);
        await Lessons.TakeAsync(fixture, browser, "de-a1-hallo", right: _ => true);

        // practice.lesson-completed → review creates one card per new word (8 at "Hallo!").
        var summary = await SummaryWithNewCardsAsync(browser);
        Assert.Equal(8, summary.GetProperty("dueNew").GetInt32());
        Assert.Equal(0, summary.GetProperty("dueReview").GetInt32());
        Assert.Equal(0, summary.GetProperty("learned").GetInt32());

        var queue = await (await browser.GetAsync("/api/review/queue?timezone=Asia/Ho_Chi_Minh")).JsonAsync();
        Assert.Equal(8, queue.GetArrayLength());
        var first = queue[0];
        Assert.Equal("de-a1", first.GetProperty("courseId").GetString());
        Assert.Equal(1, first.GetProperty("zone").GetInt32());
        Assert.Equal("new", first.GetProperty("state").GetString());
        Assert.False(string.IsNullOrEmpty(first.GetProperty("word").GetString()));
        var intervals = first.GetProperty("intervals");
        var seconds = Enumerable.Range(1, 4).Select(r => intervals.GetProperty($"{r}").GetInt64()).ToList();
        Assert.Equal(seconds.Order(), seconds);
        Assert.Equal(4, seconds.Distinct().Count());
    }

    [Fact]
    public async Task ARatingIsAppliedOnceAndTheBadgeMatchesTheQueue()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);
        await Lessons.TakeAsync(fixture, browser, "de-a1-hallo", right: _ => true);
        await SummaryWithNewCardsAsync(browser);

        var card = (await (await browser.GetAsync("/api/review/queue")).JsonAsync())[0];
        var id = card.GetProperty("id").GetString();
        var shown = card.GetProperty("intervals").GetProperty("3").GetInt64();
        var reviewId = Guid.NewGuid();

        var rated = await browser.PostAsync($"/api/review/cards/{id}/review", new { rating = 3, durationMs = 2100, reviewId });
        Assert.Equal(HttpStatusCode.OK, rated.StatusCode);
        var after = await rated.JsonAsync();
        Assert.Equal("learning", after.GetProperty("state").GetString());
        var due = after.GetProperty("due").GetDateTimeOffset();
        Assert.InRange((due - DateTimeOffset.UtcNow).TotalSeconds, shown - 30, shown + 5);

        // A retry with the same review id changes nothing.
        var retried = await (await browser.PostAsync($"/api/review/cards/{id}/review", new { rating = 1, durationMs = 0, reviewId })).JsonAsync();
        Assert.Equal(due, retried.GetProperty("due").GetDateTimeOffset());

        var summary = await (await browser.GetAsync("/api/review/summary")).JsonAsync();
        var queue = await (await browser.GetAsync("/api/review/queue")).JsonAsync();
        Assert.Equal(7, summary.GetProperty("dueNew").GetInt32());
        Assert.Equal(summary.GetProperty("dueNew").GetInt32() + summary.GetProperty("dueReview").GetInt32(), queue.GetArrayLength());
    }

    [Fact]
    public async Task WordsCanBeAddedByHandOnce()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);

        var added = await browser.PostAsync("/api/review/cards", new { wordId = "de-kaffee", courseId = "de-a1" });
        Assert.Equal(HttpStatusCode.Created, added.StatusCode);
        var again = await browser.PostAsync("/api/review/cards", new { wordId = "de-kaffee", courseId = "de-a1" });
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.False((await again.JsonAsync()).GetProperty("created").GetBoolean());

        var unknown = await browser.PostAsync("/api/review/cards", new { wordId = "de-nowhere", courseId = "de-a1" });
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal("unknown-word", await unknown.CodeAsync());

        var queue = await (await browser.GetAsync("/api/review/queue")).JsonAsync();
        Assert.Equal("Kaffee", Assert.Single(queue.EnumerateArray()).GetProperty("word").GetString());
    }

    [Fact]
    public async Task CardsBelongToTheirLearner()
    {
        using var owner = await Lessons.EnrolledAsync(fixture);
        await owner.PostAsync("/api/review/cards", new { wordId = "de-tee", courseId = "de-a1" });
        var id = (await (await owner.GetAsync("/api/review/queue")).JsonAsync())[0].GetProperty("id").GetString();

        using var other = await Lessons.EnrolledAsync(fixture);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"/api/review/cards/{id}/review", new { rating = 3 })).StatusCode);

        var bad = await owner.PostAsync($"/api/review/cards/{id}/review", new { rating = 5 });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Equal("bad-rating", await bad.CodeAsync());
    }

    private static Task<JsonElement> SummaryWithNewCardsAsync(Browser browser) =>
        Lessons.EventuallyAsync(async () =>
        {
            var summary = await (await browser.GetAsync("/api/review/summary")).JsonAsync();
            return summary.GetProperty("dueNew").GetInt32() > 0 ? summary : (JsonElement?)null;
        }, "cards for the lesson's words");
}
