using System.Net;
using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>
/// Lessons and exams through the gateway: practice grades, publishes, and learner moves the learner on.
/// Category=Integration: needs Docker.
/// </summary>
[Trait("Category", "Integration")]
public sealed class PracticeFlowTests(AppFixture fixture)
{
    private const string Language = "en";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ALessonIsGradedOnTheServerAndMovesTheLearnerOn()
    {
        using var browser = await EnrolledAsync();

        var start = await browser.PostAsync("/api/practice/sessions", new { stationId = "de-a1-hallo" }, language: Language);
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var session = await start.JsonAsync();
        var id = session.GetProperty("id").GetString();
        var questions = session.GetProperty("questions");
        Assert.Equal(7, questions.GetArrayLength());
        Assert.Equal("Hallo!", session.GetProperty("station").GetProperty("name").GetString());
        Assert.Equal(0, session.GetProperty("position").GetInt32());
        // The client never gets an answer before answering.
        Assert.All(questions.EnumerateArray(), q =>
        {
            Assert.False(q.TryGetProperty("answer", out _));
            Assert.False(q.TryGetProperty("note", out _));
        });

        // Starting again resumes the same session.
        var again = await (await browser.PostAsync("/api/practice/sessions", new { stationId = "de-a1-hallo" }, language: Language)).JsonAsync();
        Assert.Equal(id, again.GetProperty("id").GetString());

        // Questions go in order.
        var early = await browser.PostAsync($"/api/practice/sessions/{id}/items/1/answer", new { choice = 0 });
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        Assert.Equal("out-of-order", await early.CodeAsync());

        var exercises = await ExercisesAsync("/internal/stations/de-a1-hallo/exercises");
        var first = await (await browser.PostAsync($"/api/practice/sessions/{id}/items/0/answer", RightAnswer(questions[0], exercises))).JsonAsync();
        Assert.True(first.GetProperty("correct").GetBoolean());

        // A reload resumes at the next question.
        var reloaded = await (await browser.GetAsync($"/api/practice/sessions/{id}")).JsonAsync();
        Assert.Equal(1, reloaded.GetProperty("position").GetInt32());
        Assert.Equal(4, reloaded.GetProperty("xp").GetInt32());

        var skipped = await (await browser.PostAsync($"/api/practice/sessions/{id}/items/1/skip")).JsonAsync();
        Assert.False(skipped.GetProperty("correct").GetBoolean());
        Assert.False(string.IsNullOrEmpty(skipped.GetProperty("correctAnswer").GetString()));

        for (var n = 2; n < 7; n++)
        {
            var answer = await browser.PostAsync($"/api/practice/sessions/{id}/items/{n}/answer", RightAnswer(questions[n], exercises));
            Assert.True((await answer.JsonAsync()).GetProperty("correct").GetBoolean(), $"question {n}");
        }

        var result = await (await browser.PostAsync($"/api/practice/sessions/{id}/finish", new { utcOffsetMinutes = 420 })).JsonAsync();
        Assert.Equal(6, result.GetProperty("correct").GetInt32());
        Assert.Equal(7, result.GetProperty("total").GetInt32());
        Assert.Equal(20, result.GetProperty("xp").GetInt32());
        Assert.Equal("de-a1-ich-heisse", result.GetProperty("nextStation").GetProperty("id").GetString());

        // practice.lesson-completed → learner moves "you are here".
        await NowStationIsAsync(browser, "de-a1-ich-heisse");
    }

    [Fact]
    public async Task AnInterchangeOpensTheNextZoneOnlyWhenPassed()
    {
        using var browser = await EnrolledAsync();
        // Learner moves "you are here" asynchronously; each station opens only once it has.
        string[] stops = ["de-a1-hallo", "de-a1-ich-heisse", "de-a1-zahlen", "de-a1-pruefung-1"];
        for (var i = 0; i < stops.Length - 1; i++)
        {
            await NowStationIsAsync(browser, stops[i]);
            await TakeAsync(browser, stops[i], right: _ => true);
        }

        await NowStationIsAsync(browser, "de-a1-pruefung-1");

        // Everything skipped: failed, nothing moves.
        var failed = await TakeAsync(browser, "de-a1-pruefung-1", right: _ => false);
        Assert.False(failed.GetProperty("passed").GetBoolean());
        Assert.Equal(0, failed.GetProperty("xp").GetInt32());
        Assert.Equal(JsonValueKind.Null, failed.GetProperty("nextStation").ValueKind);

        // All right: passed, the next zone opens.
        var passed = await TakeAsync(browser, "de-a1-pruefung-1", right: _ => true);
        Assert.True(passed.GetProperty("passed").GetBoolean());
        Assert.Equal(20, passed.GetProperty("total").GetInt32());
        Assert.Equal(50, passed.GetProperty("xp").GetInt32());
        await NowStationIsAsync(browser, "de-a1-im-cafe");

        var line = await (await browser.GetAsync("/api/lines/de-a1")).JsonAsync();
        Assert.Equal(1, line.GetProperty("summary").GetProperty("interchangesPassed").GetInt32());
    }

    [Fact]
    public async Task LockedAndUnknownStationsCannotBeStarted()
    {
        using var browser = await EnrolledAsync();

        var locked = await browser.PostAsync("/api/practice/sessions", new { stationId = "de-a1-zahlen" });
        Assert.Equal(HttpStatusCode.Forbidden, locked.StatusCode);
        Assert.Equal("locked", await locked.CodeAsync());

        var unknown = await browser.PostAsync("/api/practice/sessions", new { stationId = "de-a1-nowhere" });
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal("unknown-station", await unknown.CodeAsync());

        var notEnrolled = await browser.PostAsync("/api/practice/sessions", new { stationId = "en-b1-small-talk" });
        Assert.Equal(HttpStatusCode.Forbidden, notEnrolled.StatusCode);
        Assert.Equal("not-enrolled", await notEnrolled.CodeAsync());
    }

    [Fact]
    public async Task SessionsBelongToTheirLearnerAndNeedTheCsrfHeader()
    {
        using var owner = await EnrolledAsync();
        var session = await (await owner.PostAsync("/api/practice/sessions", new { stationId = "de-a1-hallo" })).JsonAsync();
        var id = session.GetProperty("id").GetString();

        using var other = await EnrolledAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/practice/sessions/{id}")).StatusCode);

        var noCsrf = await owner.PostAsync($"/api/practice/sessions/{id}/abandon", csrf: false);
        Assert.Equal(HttpStatusCode.Forbidden, noCsrf.StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/api/practice/sessions/{id}/abandon")).StatusCode);
        var restarted = await (await owner.PostAsync("/api/practice/sessions", new { stationId = "de-a1-hallo" })).JsonAsync();
        Assert.NotEqual(id, restarted.GetProperty("id").GetString());
    }

    [Fact]
    public async Task CatalogTellsPracticeTheStationTitleAndWords()
    {
        using var catalog = fixture.Direct("catalog", withSecret: true);
        var station = JsonDocument.Parse(await catalog.GetStringAsync("/internal/stations/de-a1-am-bahnhof", Ct)).RootElement;
        Assert.Equal("Am Bahnhof", station.GetProperty("title").GetString());
        Assert.Contains(station.GetProperty("wordIds").EnumerateArray(), w => w.GetString() == "de-bahnhof");
    }

    /// <summary>Starts a station and answers every question (right ones correctly, the rest skipped), then finishes.</summary>
    private async Task<JsonElement> TakeAsync(Browser browser, string stationId, Func<int, bool> right)
    {
        var start = await browser.PostAsync("/api/practice/sessions", new { stationId }, language: Language);
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var session = await start.JsonAsync();
        var id = session.GetProperty("id").GetString();
        var station = session.GetProperty("station");
        var exercises = await ExercisesAsync(session.GetProperty("kind").GetString() == "exam"
            ? $"/internal/zones/{station.GetProperty("zoneId").GetString()}/exercises"
            : $"/internal/stations/{stationId}/exercises");

        var questions = session.GetProperty("questions");
        for (var n = 0; n < questions.GetArrayLength(); n++)
        {
            var response = right(n)
                ? await browser.PostAsync($"/api/practice/sessions/{id}/items/{n}/answer", RightAnswer(questions[n], exercises))
                : await browser.PostAsync($"/api/practice/sessions/{id}/items/{n}/skip");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        var finish = await browser.PostAsync($"/api/practice/sessions/{id}/finish", new { utcOffsetMinutes = 0 });
        Assert.Equal(HttpStatusCode.OK, finish.StatusCode);
        return await finish.JsonAsync();
    }

    /// <summary>Catalog's exercises with their answers, by id (what only services can read).</summary>
    private async Task<Dictionary<string, JsonElement>> ExercisesAsync(string path)
    {
        using var catalog = fixture.Direct("catalog", withSecret: true);
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.AcceptLanguage.ParseAdd(Language);
        using var response = await catalog.SendAsync(request, Ct);
        response.EnsureSuccessStatusCode();
        var list = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct)).RootElement;
        return list.EnumerateArray().ToDictionary(x => x.GetProperty("id").GetString()!);
    }

    /// <summary>The right answer for a session question: options are shuffled per session, so match by text.</summary>
    private static object RightAnswer(JsonElement question, Dictionary<string, JsonElement> exercises)
    {
        var exercise = exercises[question.GetProperty("exerciseId").GetString()!];
        var options = question.GetProperty("options").EnumerateArray().Select(o => o.GetString()!).ToList();
        var answer = exercise.GetProperty("answer");
        if (answer.TryGetProperty("tokens", out var tokens) && tokens.ValueKind == JsonValueKind.Array)
        {
            var used = new bool[options.Count];
            var picked = new List<int>();
            foreach (var token in tokens.EnumerateArray().Select(t => t.GetString()))
            {
                var i = Enumerable.Range(0, options.Count).First(i => !used[i] && options[i] == token);
                used[i] = true;
                picked.Add(i);
            }

            return new { tokens = picked };
        }

        var text = exercise.GetProperty("options")[answer.GetProperty("index").GetInt32()].GetString();
        return new { choice = options.IndexOf(text!) };
    }

    /// <summary>Waits for learner to process practice's event (outbox → NATS → inbox).</summary>
    private static async Task NowStationIsAsync(Browser browser, string stationId)
    {
        for (var i = 0; ; i++)
        {
            var line = await (await browser.GetAsync("/api/lines/de-a1")).JsonAsync();
            var now = line.GetProperty("zones").EnumerateArray()
                .SelectMany(z => z.GetProperty("stations").EnumerateArray())
                .FirstOrDefault(s => s.GetProperty("state").GetString() == "now");
            if (now.ValueKind != JsonValueKind.Undefined && now.GetProperty("id").GetString() == stationId)
            {
                return;
            }

            Assert.True(i < 60, $"\"you are here\" didn't move to {stationId} within 30 s");
            await Task.Delay(500, Ct);
        }
    }

    private async Task<Browser> EnrolledAsync()
    {
        var browser = fixture.NewBrowser();
        Assert.Equal(HttpStatusCode.Created, (await browser.RegisterAsync(Browser.NewEmail())).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await browser.PostAsync("/api/learner/me/enrollments", new { courseId = "de-a1" })).StatusCode);
        return browser;
    }
}
