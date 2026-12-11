using System.Net;
using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>Shared steps of the end-to-end tests: enrolling, taking a station, waiting for events.</summary>
internal static class Lessons
{
    public const string Language = "en";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    /// <summary>
    /// Starts a station and answers every question (right ones correctly, the rest skipped), then finishes.
    /// <paramref name="utcOffsetMinutes"/> is the browser's offset, which decides the lesson's local day.
    /// </summary>
    public static async Task<JsonElement> TakeAsync(
        AppFixture fixture, Browser browser, string stationId, Func<int, bool> right, int utcOffsetMinutes = 0)
    {
        var start = await browser.PostAsync("/api/practice/sessions", new { stationId }, language: Language);
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var session = await start.JsonAsync();
        var id = session.GetProperty("id").GetString();
        var station = session.GetProperty("station");
        var exercises = await ExercisesAsync(fixture, session.GetProperty("kind").GetString() == "exam"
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

        var finish = await browser.PostAsync($"/api/practice/sessions/{id}/finish", new { utcOffsetMinutes });
        Assert.Equal(HttpStatusCode.OK, finish.StatusCode);
        return await finish.JsonAsync();
    }

    /// <summary>Catalog's exercises with their answers, by id (what only services can read).</summary>
    public static async Task<Dictionary<string, JsonElement>> ExercisesAsync(AppFixture fixture, string path)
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
    public static object RightAnswer(JsonElement question, Dictionary<string, JsonElement> exercises)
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
    public static async Task NowStationIsAsync(Browser browser, string stationId)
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

    /// <summary>A new learner, signed up and enrolled in <paramref name="courseId"/>.</summary>
    public static async Task<Browser> EnrolledAsync(AppFixture fixture, string courseId = "de-a1")
    {
        var browser = fixture.NewBrowser();
        Assert.Equal(HttpStatusCode.Created, (await browser.RegisterAsync(Browser.NewEmail())).StatusCode);
        // Learner creates its row from identity.user-registered; wait for it so every part of a page is there.
        for (var i = 0; (await browser.GetAsync("/api/learner/me")).StatusCode != HttpStatusCode.OK; i++)
        {
            Assert.True(i < 60, "the learner wasn't created within 30 s");
            await Task.Delay(500, Ct);
        }

        Assert.Equal(HttpStatusCode.Created, (await browser.PostAsync("/api/learner/me/enrollments", new { courseId })).StatusCode);
        return browser;
    }

    /// <summary>
    /// Polls <paramref name="probe"/> every 500 ms until it returns a value (events travel outbox → NATS →
    /// inbox asynchronously); fails after 30 s.
    /// </summary>
    public static async Task<JsonElement> EventuallyAsync(Func<Task<JsonElement?>> probe, string what)
    {
        for (var i = 0; ; i++)
        {
            if (await probe() is JsonElement value)
            {
                return value;
            }

            Assert.True(i < 60, $"{what} didn't happen within 30 s");
            await Task.Delay(500, Ct);
        }
    }
}
