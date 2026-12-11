using System.Net;
using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>
/// Achievements awards tickets from other services' events and answers through the gateway.
/// Category=Integration: needs Docker.
/// </summary>
[Trait("Category", "Integration")]
public sealed class TicketFlowTests(AppFixture fixture)
{
    [Fact]
    public async Task AFirstPerfectLessonEarnsTwoTicketsShownOnce()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);

        var before = await (await browser.GetAsync("/api/achievements/me/tickets")).JsonAsync();
        Assert.Equal(12, before.GetProperty("total").GetInt32());
        Assert.Equal(0, before.GetProperty("earned").GetInt32());

        await Lessons.TakeAsync(fixture, browser, "de-a1-hallo", right: _ => true);

        // practice.lesson-completed reaches achievements on its own time.
        var tickets = await Lessons.EventuallyAsync(async () =>
        {
            var tickets = await (await browser.GetAsync("/api/achievements/me/tickets")).JsonAsync();
            return tickets.GetProperty("earned").GetInt32() >= 2 ? tickets : null;
        }, "the first tickets");
        var earned = tickets.GetProperty("tickets").EnumerateArray()
            .Where(t => t.GetProperty("earned").GetBoolean())
            .Select(t => t.GetProperty("code").GetString())
            .Order()
            .ToArray();
        Assert.Equal(["first-station", "perfect-run"], earned);

        // The shell hands new tickets to the app's toast until they are marked seen.
        var shell = await (await browser.GetAsync("/api/shell")).JsonAsync();
        Assert.Equal(2, shell.GetProperty("newTickets").GetArrayLength());
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsync("/api/achievements/me/tickets/seen", new { })).StatusCode);
        var none = (await (await browser.GetAsync("/api/shell")).JsonAsync()).GetProperty("newTickets");
        Assert.Equal(JsonValueKind.Array, none.ValueKind);
        Assert.Equal(0, none.GetArrayLength());
    }

    [Fact]
    public async Task TicketsNeedASignedInUser()
    {
        using var anonymous = fixture.NewBrowser();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/achievements/me/tickets")).StatusCode);
    }
}
