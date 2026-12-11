using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>Catalog, enrollments and the Lines aggregate, end to end. Category=Integration: needs Docker.</summary>
[Trait("Category", "Integration")]
public sealed class LinesFlowTests(AppFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ANewLearnerEnrollsAndStartsAtTheFirstStation()
    {
        using var browser = await SignedUpAsync();

        Assert.Equal(0, (await (await browser.GetAsync("/api/learner/me/enrollments")).JsonAsync()).GetArrayLength());
        var courses = await (await browser.GetAsync("/api/catalog/courses")).JsonAsync();
        Assert.Equal(11, Course(courses, "de-a1").GetProperty("stations").GetInt32());
        Assert.Equal(8, Course(courses, "en-b1").GetProperty("stations").GetInt32());

        var before = await browser.GetAsync("/api/lines/de-a1");
        Assert.Equal(HttpStatusCode.NotFound, before.StatusCode);
        Assert.Equal("not-enrolled", await before.CodeAsync());

        var enrolled = await browser.PostAsync("/api/learner/me/enrollments", new { courseId = "de-a1" });
        Assert.Equal(HttpStatusCode.Created, enrolled.StatusCode);
        Assert.Equal("de-a1-hallo", (await enrolled.JsonAsync()).GetProperty("currentStationId").GetString());
        Assert.Equal(HttpStatusCode.OK, (await browser.PostAsync("/api/learner/me/enrollments", new { courseId = "de-a1" })).StatusCode);

        var line = await (await browser.GetAsync("/api/lines/de-a1")).JsonAsync();
        Assert.Equal(0, line.GetProperty("missing").GetArrayLength());
        Assert.Equal("Deutsch", line.GetProperty("course").GetProperty("name").GetString());
        var summary = line.GetProperty("summary");
        Assert.Equal(0, summary.GetProperty("stationsDone").GetInt32());
        Assert.Equal(11, summary.GetProperty("stations").GetInt32());
        Assert.Equal(3, summary.GetProperty("interchanges").GetInt32());
        Assert.Equal(11, summary.GetProperty("stopsToNextLevel").GetInt32());
        Assert.Equal("A2", summary.GetProperty("nextLevel").GetString());

        var zones = line.GetProperty("zones");
        Assert.Equal(["Erste Schritte", "Unterwegs", "Zu Hause"], zones.EnumerateArray().Select(z => z.GetProperty("title").GetString()));
        var states = zones.EnumerateArray().SelectMany(z => z.GetProperty("stations").EnumerateArray()).Select(s => s.GetProperty("state").GetString()).ToList();
        Assert.Equal("now", states[0]);
        Assert.All(states.Skip(1), s => Assert.Equal("locked", s));

        var enrollments = await (await browser.GetAsync("/api/learner/me/enrollments")).JsonAsync();
        Assert.Equal("de-a1", enrollments[0].GetProperty("courseId").GetString());
    }

    [Fact]
    public async Task EnrollingInAnUnknownCourseIsNotFound()
    {
        using var browser = await SignedUpAsync();

        var response = await browser.PostAsync("/api/learner/me/enrollments", new { courseId = "xx-c2" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("unknown-course", await response.CodeAsync());
    }

    [Fact]
    public async Task LearnerTextFollowsTheUiLanguageButLessonContentDoesNot()
    {
        using var browser = await SignedUpAsync();

        var station = await (await browser.GetAsync("/api/catalog/stations/de-a1-am-bahnhof", "vi-VN,vi;q=0.9")).JsonAsync();
        Assert.Equal("Am Bahnhof", station.GetProperty("name").GetString());
        Assert.Equal("Ở nhà ga", station.GetProperty("subtitle").GetString());
        Assert.Equal(12, station.GetProperty("newWords").GetInt32());
        Assert.Equal(6, station.GetProperty("number").GetInt32());
        var first = station.GetProperty("words")[0];
        Assert.Equal("die", first.GetProperty("article").GetString());
        Assert.Equal("Fahrkarte", first.GetProperty("lemma").GetString());

        var map = await (await browser.GetAsync("/api/catalog/courses/de-a1/map", "de")).JsonAsync();
        Assert.Equal("Begrüßungen", map.GetProperty("zones")[0].GetProperty("stations")[0].GetProperty("subtitle").GetString());

        var words = await (await browser.GetAsync("/api/catalog/words?ids=de-bahnhof,en-deadline", "vi")).JsonAsync();
        Assert.Equal("nhà ga", words[0].GetProperty("translation").GetString());
        Assert.Equal("hạn chót", words[1].GetProperty("translation").GetString());

        // Generated audio: an opaque clip name, served from the audio base URL (R2; nginx here).
        var audioUrl = words[0].GetProperty("audioUrl").GetString();
        Assert.Matches("/[0-9a-f]{24}\\.mp3$", audioUrl);
        Assert.DoesNotContain("bahnhof", audioUrl, StringComparison.OrdinalIgnoreCase);
        Assert.NotNull(words[0].GetProperty("example").GetProperty("audioUrl").GetString());
        using var plain = new HttpClient();
        using var clip = await plain.GetAsync(audioUrl, TestContext.Current.CancellationToken);
        Assert.True(clip.StatusCode == HttpStatusCode.OK, $"{audioUrl}: {clip.StatusCode}");
        Assert.Equal("audio/mpeg", clip.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task InternalEndpointsAreNotRoutedByTheGateway()
    {
        using var browser = await SignedUpAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync("/api/catalog/internal/stations/de-a1-am-bahnhof/exercises")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync($"/api/learner/internal/users/{Guid.NewGuid()}/stations/de-a1-hallo/access")).StatusCode);
    }

    [Fact]
    public async Task InternalEndpointsNeedTheSharedSecret()
    {
        using var anonymous = fixture.Direct("catalog");
        Assert.Equal(HttpStatusCode.Forbidden, (await anonymous.GetAsync("/internal/stations/de-a1-am-bahnhof/exercises", Ct)).StatusCode);

        using var service = fixture.Direct("catalog", withSecret: true);
        var exercises = JsonDocument.Parse(await service.GetStringAsync("/internal/stations/de-a1-am-bahnhof/exercises", Ct)).RootElement;
        Assert.Equal(7, exercises.GetArrayLength());
        Assert.Equal(0, exercises[0].GetProperty("answer").GetProperty("index").GetInt32());
    }

    [Fact]
    public async Task WordBatchReturnsWordsWithTheirZone()
    {
        using var service = fixture.Direct("catalog", withSecret: true);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/internal/words/batch")
        {
            Content = JsonContent.Create(new { ids = new[] { "de-kaffee", "de-nowhere", "de-kaffee" } }),
        };
        request.Headers.AcceptLanguage.ParseAdd("vi");
        var response = await service.SendAsync(request, Ct);
        response.EnsureSuccessStatusCode();
        var words = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct)).RootElement;

        Assert.Equal(1, words.GetArrayLength());
        Assert.Equal("Kaffee", words[0].GetProperty("word").GetProperty("lemma").GetString());
        Assert.Equal(2, words[0].GetProperty("zone").GetInt32());
    }

    [Fact]
    public async Task OnlyDoneAndNowStationsCanBeStarted()
    {
        using var browser = await SignedUpAsync();
        var userId = await UserIdAsync(browser);
        await browser.PostAsync("/api/learner/me/enrollments", new { courseId = "de-a1" });
        using var learner = fixture.Direct("learner", withSecret: true);

        async Task<(bool Allowed, string? Reason)> AccessAsync(string station)
        {
            var body = JsonDocument.Parse(await learner.GetStringAsync($"/internal/users/{userId}/stations/{station}/access", Ct)).RootElement;
            return (body.GetProperty("allowed").GetBoolean(), body.GetProperty("reason").GetString());
        }

        Assert.Equal((true, "now"), await AccessAsync("de-a1-hallo"));
        Assert.Equal((false, "locked"), await AccessAsync("de-a1-zahlen"));
        Assert.Equal((false, "not-enrolled"), await AccessAsync("en-b1-small-talk"));
        Assert.Equal((false, "unknown-station"), await AccessAsync("de-a1-nowhere"));
    }

    [Fact]
    public async Task DeletingTheAccountRemovesTheEnrollments()
    {
        using var browser = await SignedUpAsync();
        var userId = await UserIdAsync(browser);
        await browser.PostAsync("/api/learner/me/enrollments", new { courseId = "de-a1" });
        using var learner = fixture.Direct("learner", withSecret: true);

        Assert.Equal(HttpStatusCode.NoContent, (await browser.SendAsync(HttpMethod.Delete, "/api/auth/account")).StatusCode);

        // identity.account-deleted → learner removes the enrollment.
        for (var i = 0; ; i++)
        {
            var body = JsonDocument.Parse(await learner.GetStringAsync($"/internal/users/{userId}/stations/de-a1-hallo/access", Ct)).RootElement;
            if (body.GetProperty("reason").GetString() == "not-enrolled")
            {
                break;
            }

            Assert.True(i < 60, "the enrollment is still there after 30 s");
            await Task.Delay(500, Ct);
        }
    }

    private async Task<Browser> SignedUpAsync()
    {
        var browser = fixture.NewBrowser();
        Assert.Equal(HttpStatusCode.Created, (await browser.RegisterAsync(Browser.NewEmail())).StatusCode);
        return browser;
    }

    private static async Task<string> UserIdAsync(Browser browser) =>
        (await (await browser.GetAsync("/api/auth/me")).JsonAsync()).GetProperty("id").GetString()!;

    private static JsonElement Course(JsonElement courses, string id) =>
        courses.EnumerateArray().Single(c => c.GetProperty("id").GetString() == id);
}
