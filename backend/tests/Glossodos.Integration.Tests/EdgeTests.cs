using System.Net;

namespace Glossodos.Integration.Tests;

/// <summary>What the gateway enforces for every request: rate limits, body size and response headers.</summary>
[Trait("Category", "Integration")]
public sealed class EdgeTests(AppFixture fixture)
{
    [Fact]
    public async Task AnAnonymousBurstIsRateLimited()
    {
        using var browser = fixture.NewBrowser();
        var statuses = new List<HttpStatusCode>();
        HttpResponseMessage? limited = null;
        for (var i = 0; i < 80 && limited is null; i++)
        {
            var response = await browser.GetAsync("/api/auth/me");
            statuses.Add(response.StatusCode);
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
            {
                limited = response;
            }
        }

        Assert.NotNull(limited);
        Assert.Equal("rate-limited", await limited.CodeAsync());
        Assert.NotNull(limited.Headers.RetryAfter);
        Assert.True(statuses.Count > 50, $"limited after only {statuses.Count} requests");
    }

    [Fact]
    public async Task ASignedInUserIsNotLimitedByTheAnonymousBucket()
    {
        using var browser = fixture.NewBrowser();
        await browser.RegisterAsync(Browser.NewEmail());

        for (var i = 0; i < 70; i++)
        {
            var response = await browser.GetAsync("/api/auth/me");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
    }

    [Fact]
    public async Task AnOversizedBodyIsRefused()
    {
        using var browser = fixture.NewBrowser();
        var response = await browser.PostAsync("/api/auth/login", new { email = new string('a', 300_000), password = "x" });

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
    }

    [Fact]
    public async Task ResponsesCarrySecurityHeaders()
    {
        using var browser = fixture.NewBrowser();
        var response = await browser.GetAsync("/api/auth/me");

        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", response.Headers.GetValues("X-Frame-Options").Single());
        Assert.Contains("frame-ancestors 'none'", response.Headers.GetValues("Content-Security-Policy").Single());
    }

    [Fact]
    public async Task StatusReportsEveryServiceUp()
    {
        using var browser = fixture.NewBrowser();
        var response = await browser.GetAsync("/api/status");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.JsonAsync();
        Assert.Equal("ok", json.GetProperty("status").GetString());
        var services = json.GetProperty("services").EnumerateArray().Select(s => s.GetProperty("name").GetString()).ToList();
        Assert.Superset(new HashSet<string?> { "identity", "catalog", "learner", "practice", "progress", "review", "achievements", "notifications" }, services.ToHashSet());
        Assert.All(json.GetProperty("services").EnumerateArray(), s => Assert.True(s.GetProperty("up").GetBoolean()));
    }
}
