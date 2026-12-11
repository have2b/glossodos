using System.Net;
using System.Text.RegularExpressions;

namespace Glossodos.Integration.Tests;

/// <summary>End-to-end auth flows through the gateway. Category=Integration: needs Docker and the Rust toolchain.</summary>
[Trait("Category", "Integration")]
public sealed partial class AuthFlowTests(AppFixture fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task SignUpCreatesTheSessionAndTheLearner()
    {
        using var browser = fixture.NewBrowser();
        var email = Browser.NewEmail();

        var registered = await browser.RegisterAsync(email);
        Assert.Equal(HttpStatusCode.Created, registered.StatusCode);
        Assert.Equal("Linh Tran", (await registered.JsonAsync()).GetProperty("name").GetString());
        Assert.NotNull(browser.SessionCookie);

        var me = await browser.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var userId = (await me.JsonAsync()).GetProperty("id").GetString();

        // identity.user-registered → NATS → learner creates the row with a pass number.
        var learner = await EventuallyAsync(() => browser.GetAsync("/api/learner/me"));
        var pass = (await learner.JsonAsync()).GetProperty("passNumber").GetString();
        Assert.Matches(PassNumber(), pass);

        // The Rust service accepts the gateway-forwarded token.
        var progress = await browser.GetAsync("/api/progress/me");
        Assert.Equal(HttpStatusCode.OK, progress.StatusCode);
        Assert.Equal(userId, (await progress.JsonAsync()).GetProperty("userId").GetString());
    }

    [Fact]
    public async Task SignUpWithATakenEmailIsAConflict()
    {
        using var browser = fixture.NewBrowser();
        var email = Browser.NewEmail();
        await browser.RegisterAsync(email);

        using var other = fixture.NewBrowser();
        var again = await other.RegisterAsync(email);

        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        Assert.Equal("email-taken", await again.CodeAsync());
        Assert.Null(other.SessionCookie);
    }

    [Fact]
    public async Task SignOutAndSignInAgain()
    {
        using var browser = fixture.NewBrowser();
        var email = Browser.NewEmail();
        await browser.RegisterAsync(email, "first password");

        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsync("/api/auth/logout")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/auth/me")).StatusCode);

        var wrong = await browser.LoginAsync(email, "not the password");
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        Assert.Equal("invalid-credentials", await wrong.CodeAsync());

        var right = await browser.LoginAsync(email, "first password");
        Assert.Equal(HttpStatusCode.OK, right.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await browser.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task ExpiringAccessTokensAreRefreshedTransparently()
    {
        // The fixture makes access tokens live 30 s, under the gateway's 1-minute margin, so every
        // request refreshes: the session keeps working and the cookie is re-issued each time.
        using var browser = fixture.NewBrowser();
        await browser.RegisterAsync(Browser.NewEmail());
        var first = browser.SessionCookie;

        Assert.Equal(HttpStatusCode.OK, (await browser.GetAsync("/api/progress/me")).StatusCode);
        var second = browser.SessionCookie;
        Assert.Equal(HttpStatusCode.OK, (await browser.GetAsync("/api/progress/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await browser.GetAsync("/api/auth/me")).StatusCode);

        Assert.NotEqual(first, second);
        Assert.NotEqual(second, browser.SessionCookie);
    }

    [Fact]
    public async Task ServicesRejectRequestsWithoutASession()
    {
        using var browser = fixture.NewBrowser();

        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/learner/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/progress/me")).StatusCode);

        // Straight to the Rust service, bypassing the gateway: no token, no access.
        using var direct = new HttpClient { BaseAddress = fixture.App.GetEndpoint("progress", "http") };
        Assert.Equal(HttpStatusCode.Unauthorized, (await direct.GetAsync("/me", Ct)).StatusCode);
        direct.DefaultRequestHeaders.Authorization = new("Bearer", "forged.token.value");
        Assert.Equal(HttpStatusCode.Unauthorized, (await direct.GetAsync("/me", Ct)).StatusCode);
    }

    [Fact]
    public async Task MutationsWithoutTheCsrfHeaderAreRefused()
    {
        using var browser = fixture.NewBrowser();
        var email = Browser.NewEmail();

        var forged = await browser.PostAsync("/api/auth/register", new { email, password = "correct horse", displayName = "X" }, csrf: false);

        Assert.Equal(HttpStatusCode.Forbidden, forged.StatusCode);
        Assert.Equal("csrf", await forged.CodeAsync());
        Assert.Null(browser.SessionCookie);
    }

    [Fact]
    public async Task FiveWrongPasswordsLockTheAccount()
    {
        using var browser = fixture.NewBrowser();
        var email = Browser.NewEmail();
        await browser.RegisterAsync(email, "the password");
        await browser.PostAsync("/api/auth/logout");

        for (var i = 0; i < 5; i++)
        {
            await browser.LoginAsync(email, "wrong");
        }

        var locked = await browser.LoginAsync(email, "the password");
        Assert.Equal(HttpStatusCode.Forbidden, locked.StatusCode);
        Assert.Equal("locked-out", await locked.CodeAsync());
        Assert.True((await locked.JsonAsync()).GetProperty("retryAfter").GetInt32() > 0);
        Assert.NotNull(locked.Headers.RetryAfter);
    }

    [Fact]
    public async Task TooManySignInsFromOneAddressAreRateLimited()
    {
        using var browser = fixture.NewBrowser();
        HttpResponseMessage? last = null;
        for (var i = 0; i < 11; i++)
        {
            last = await browser.LoginAsync(Browser.NewEmail(), "whatever!");
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, last!.StatusCode);
        Assert.Equal("rate-limited", await last.CodeAsync());
        Assert.NotNull(last.Headers.RetryAfter);
    }

    [Fact]
    public async Task ForgotPasswordSendsALinkThatResetsIt()
    {
        using var browser = fixture.NewBrowser();
        var email = Browser.NewEmail();
        await browser.RegisterAsync(email, "old password");

        Assert.Equal(HttpStatusCode.Accepted, (await browser.PostAsync("/api/auth/password/forgot", new { email })).StatusCode);
        // Unknown addresses get the same answer.
        Assert.Equal(HttpStatusCode.Accepted, (await browser.PostAsync("/api/auth/password/forgot", new { email = Browser.NewEmail() })).StatusCode);

        var text = await fixture.LatestMailTextAsync(email, Ct);
        Assert.Contains("Glossodos", text, StringComparison.Ordinal);
        Assert.Contains("http://localhost:3000/auth/reset?", text, StringComparison.Ordinal);
        var token = Uri.UnescapeDataString(Browser.ResetToken().Match(text).Groups[1].Value);

        var bad = await browser.PostAsync("/api/auth/password/reset", new { email, token = "bm9wZQ", password = "new password" });
        Assert.Equal("invalid-reset-token", await bad.CodeAsync());

        var reset = await browser.PostAsync("/api/auth/password/reset", new { email, token, password = "new password" });
        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);

        // The reset revoked the old session's refresh token.
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/auth/me")).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await browser.LoginAsync(email, "old password")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await browser.LoginAsync(email, "new password")).StatusCode);
    }

    [Fact]
    public async Task PasskeySignInOptionsNameTheSite()
    {
        using var browser = fixture.NewBrowser();

        var options = await browser.PostAsync("/api/auth/passkey/login/options");

        Assert.Equal(HttpStatusCode.OK, options.StatusCode);
        var body = await options.JsonAsync();
        Assert.Equal("localhost", body.GetProperty("options").GetProperty("rpId").GetString());
        Assert.False(string.IsNullOrEmpty(body.GetProperty("state").GetString()));
    }

    [Fact]
    public async Task IdentityRefusesAnonymousCallsThatBypassTheGateway()
    {
        using var direct = new HttpClient { BaseAddress = fixture.App.GetEndpoint("identity", "http") };

        var register = await direct.PostAsync("/register", JsonContent(new { email = Browser.NewEmail(), password = "correct horse", displayName = "X" }), Ct);

        Assert.Equal(HttpStatusCode.Forbidden, register.StatusCode);
    }

    [Fact]
    public async Task DeletingTheAccountEndsTheSessionAndTheAccount()
    {
        using var browser = fixture.NewBrowser();
        var email = Browser.NewEmail();
        await browser.RegisterAsync(email, "the password");
        await EventuallyAsync(() => browser.GetAsync("/api/learner/me"));

        var deleted = await browser.SendAsync(HttpMethod.Delete, "/api/auth/account");

        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal("invalid-credentials", await (await browser.LoginAsync(email, "the password")).CodeAsync());
    }

    [Fact]
    public async Task ThePasswordChangesWithTheCurrentOneAndNeverLeavesTheAccountWithoutAWayIn()
    {
        using var browser = fixture.NewBrowser();
        var email = Browser.NewEmail();
        await browser.RegisterAsync(email, "the password");

        var methods = await (await browser.GetAsync("/api/auth/methods")).JsonAsync();
        Assert.True(methods.GetProperty("password").GetBoolean());
        Assert.Empty(methods.GetProperty("passkeys").EnumerateArray());

        var wrong = await browser.SendAsync(HttpMethod.Put, "/api/auth/methods/password", new { currentPassword = "not it", newPassword = "a new password" });
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        Assert.Equal("invalid-credentials", await wrong.CodeAsync());

        var changed = await browser.SendAsync(HttpMethod.Put, "/api/auth/methods/password", new { currentPassword = "the password", newPassword = "a new password" });
        Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);

        // The password is the only way in, so it stays; an unknown passkey is not found.
        var removed = await browser.SendAsync(HttpMethod.Delete, "/api/auth/methods/password");
        Assert.Equal(HttpStatusCode.Conflict, removed.StatusCode);
        Assert.Equal("last-method", await removed.CodeAsync());
        var renamed = await browser.SendAsync(HttpMethod.Patch, "/api/auth/methods/passkeys/AAAA", new { name = "Laptop" });
        Assert.Equal(HttpStatusCode.NotFound, renamed.StatusCode);

        using var other = fixture.NewBrowser();
        Assert.Equal("invalid-credentials", await (await other.LoginAsync(email, "the password")).CodeAsync());
        Assert.Equal(HttpStatusCode.OK, (await other.LoginAsync(email, "a new password")).StatusCode);
    }

    private static System.Net.Http.Json.JsonContent JsonContent(object body) => System.Net.Http.Json.JsonContent.Create(body);

    /// <summary>Retries until 200 (events are asynchronous), up to 30 s.</summary>
    private static async Task<HttpResponseMessage> EventuallyAsync(Func<Task<HttpResponseMessage>> request)
    {
        for (var i = 0; ; i++)
        {
            var response = await request();
            if (response.StatusCode == HttpStatusCode.OK || i == 60)
            {
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                return response;
            }

            await Task.Delay(500, Ct);
        }
    }

    [GeneratedRegex(@"^\d{4,}-\d{4}$")]
    private static partial Regex PassNumber();
}
