using System.Net;
using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>The first-run flow: a placement test moves a new learner along the line, and onboarding is remembered.</summary>
[Trait("Category", "Integration")]
public sealed class OnboardingFlowTests(AppFixture fixture)
{
    [Fact]
    public async Task APerfectPlacementStartsTheLearnerInTheLastZone()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);
        Assert.False((await (await browser.GetAsync("/api/learner/me")).JsonAsync()).GetProperty("onboarded").GetBoolean());

        var start = await browser.PostAsync("/api/practice/placements", new { courseId = "de-a1" }, language: Lessons.Language);
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var session = await start.JsonAsync();
        Assert.Equal("placement", session.GetProperty("kind").GetString());
        var id = session.GetProperty("id").GetString();

        // The answers of every zone's exercises, as only services can read them.
        var outline = await OutlineAsync();
        var zones = outline.Select(s => s.Zone).Distinct().ToList();
        var exercises = new Dictionary<string, JsonElement>();
        foreach (var zone in zones)
        {
            foreach (var (key, value) in await Lessons.ExercisesAsync(fixture, $"/internal/zones/{zone}/exercises"))
            {
                exercises[key] = value;
            }
        }

        var questions = session.GetProperty("questions");
        for (var n = 0; n < questions.GetArrayLength(); n++)
        {
            var answer = await browser.PostAsync($"/api/practice/sessions/{id}/items/{n}/answer", Lessons.RightAnswer(questions[n], exercises));
            Assert.Equal(HttpStatusCode.OK, answer.StatusCode);
        }

        var finish = await browser.PostAsync($"/api/practice/sessions/{id}/finish", new { utcOffsetMinutes = 0 });
        Assert.Equal(HttpStatusCode.OK, finish.StatusCode);
        var result = await finish.JsonAsync();
        var placement = result.GetProperty("placement");
        Assert.Equal(zones.Count, placement.GetProperty("startZoneNumber").GetInt32());
        Assert.Equal(0, result.GetProperty("xp").GetInt32());

        var lastZoneStart = outline.First(s => s.Zone == zones[^1]).Id;
        Assert.Equal(lastZoneStart, result.GetProperty("nextStation").GetProperty("id").GetString());
        await Lessons.NowStationIsAsync(browser, lastZoneStart);

        // Once past the first station there is no second placement test.
        var again = await browser.PostAsync("/api/practice/placements", new { courseId = "de-a1" });
        Assert.Equal(HttpStatusCode.Forbidden, again.StatusCode);
        Assert.Equal("placement-closed", await again.CodeAsync());
    }

    [Fact]
    public async Task FinishingOnboardingIsRemembered()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);

        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsync("/api/learner/me/onboarding")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsync("/api/learner/me/onboarding")).StatusCode);

        Assert.True((await (await browser.GetAsync("/api/learner/me")).JsonAsync()).GetProperty("onboarded").GetBoolean());
    }

    [Fact]
    public async Task APlacementNeedsAnEnrollment()
    {
        using var browser = fixture.NewBrowser();
        await browser.RegisterAsync(Browser.NewEmail());

        var start = await browser.PostAsync("/api/practice/placements", new { courseId = "de-a1" });
        Assert.Equal(HttpStatusCode.Forbidden, start.StatusCode);
        Assert.Equal("not-enrolled", await start.CodeAsync());
    }

    private async Task<List<(string Id, string Zone)>> OutlineAsync()
    {
        using var catalog = fixture.Direct("catalog", withSecret: true);
        var json = JsonDocument.Parse(await catalog.GetStringAsync("/internal/courses/de-a1/outline", TestContext.Current.CancellationToken)).RootElement;
        return json.GetProperty("stations").EnumerateArray()
            .Select(s => (s.GetProperty("id").GetString()!, s.GetProperty("zoneId").GetString()!))
            .ToList();
    }
}
