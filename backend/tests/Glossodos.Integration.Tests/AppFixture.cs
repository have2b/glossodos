using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;

[assembly: AssemblyFixture(typeof(Glossodos.Integration.Tests.AppFixture))]

namespace Glossodos.Integration.Tests;

/// <summary>
/// The whole backend from the AppHost (Postgres, NATS, Mailpit, identity, catalog, learner, progress, practice, review, gateway),
/// started once for all tests. Docker required. The Angular app is left out (tests talk to the gateway),
/// and the data volumes too, so every run starts empty and never touches the dev database.
/// </summary>
public sealed class AppFixture : IAsyncLifetime
{
    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(10);

    public DistributedApplication App { get; private set; } = null!;

    public async ValueTask InitializeAsync()
    {
        using var cts = new CancellationTokenSource(StartTimeout);
        var builder = await DistributedApplicationTestingBuilder.CreateAsync<Projects.Glossodos_AppHost>(cts.Token);

        foreach (var resource in builder.Resources.Where(r => r.Name is "web" || r.Name.Contains("pgadmin", StringComparison.Ordinal)).ToList())
        {
            builder.Resources.Remove(resource);
        }

        // A fresh Postgres and NATS for every run: drop their data volumes. Bind mounts (the audio files) stay.
        foreach (var resource in builder.Resources)
        {
            foreach (var mount in resource.Annotations.OfType<ContainerMountAnnotation>().Where(m => m.Type == ContainerMountType.Volume).ToList())
            {
                resource.Annotations.Remove(mount);
            }
        }

        // Shorter than the gateway's 1-minute refresh margin: every request goes through a token refresh.
        var identity = (IResourceWithEnvironment)builder.Resources.Single(r => r.Name == "identity");
        builder.CreateResourceBuilder(identity).WithEnvironment("Identity__AccessTokenLifetime", "00:00:30");

        App = await builder.BuildAsync(cts.Token);
        await App.StartAsync(cts.Token);
        foreach (var name in new[] { "identity", "catalog", "learner", "progress", "practice", "review", "achievements", "notifications", "gateway" })
        {
            await App.ResourceNotifications.WaitForResourceHealthyAsync(name, cts.Token);
        }

        InternalSecret = await builder.Resources.OfType<ParameterResource>()
            .Single(p => p.Name == "internal-secret")
            .GetValueAsync(cts.Token) ?? "";
    }

    /// <summary>The shared secret services send to each other's <c>/internal</c> endpoints.</summary>
    public string InternalSecret { get; private set; } = "";

    /// <summary>A client straight to a service's own HTTP endpoint (bypassing the gateway), optionally with the internal secret.</summary>
    public HttpClient Direct(string service, bool withSecret = false)
    {
        var http = new HttpClient { BaseAddress = App.GetEndpoint(service, "http") };
        if (withSecret)
        {
            http.DefaultRequestHeaders.Add("X-Glossodos-Internal", InternalSecret);
        }

        return http;
    }

    public async ValueTask DisposeAsync()
    {
        if (App is not null)
        {
            await App.DisposeAsync();
        }
    }

    public Uri Gateway => App.GetEndpoint("gateway", "https");

    /// <summary>A cookie-keeping client, like a browser, from its own (fake) IP so rate limits don't collide.</summary>
    public Browser NewBrowser() => new(Gateway);

    /// <summary>The newest email to <paramref name="to"/> in Mailpit (waits up to 30 s), as plain text.</summary>
    public async Task<string> LatestMailTextAsync(string to, CancellationToken ct)
    {
        using var http = new HttpClient { BaseAddress = App.GetEndpoint("mailpit", "http") };
        for (var i = 0; i < 60; i++)
        {
            var search = await http.GetFromJsonAsync<JsonElement>($"api/v1/search?query={Uri.EscapeDataString($"to:\"{to}\"")}", ct);
            var messages = search.GetProperty("messages");
            if (messages.GetArrayLength() > 0)
            {
                var id = messages[0].GetProperty("ID").GetString();
                var message = await http.GetFromJsonAsync<JsonElement>($"api/v1/message/{id}", ct);
                return message.GetProperty("Text").GetString() ?? "";
            }

            await Task.Delay(500, ct);
        }

        throw new TimeoutException($"No email to {to}.");
    }
}

/// <summary>Talks to the gateway like the Angular app: cookies, the CSRF header, JSON.</summary>
public sealed partial class Browser : IDisposable
{
    private readonly HttpClient _http;

    public Browser(Uri gateway)
    {
        Cookies = new CookieContainer();
        var handler = new HttpClientHandler
        {
            CookieContainer = Cookies,
            // The gateway uses the ASP.NET development certificate.
            ServerCertificateCustomValidationCallback = HttpClientHandler.DangerousAcceptAnyServerCertificateValidator,
        };
        _http = new HttpClient(handler) { BaseAddress = gateway };
        var ip = Random.Shared.GetItems<byte>([.. Enumerable.Range(1, 254).Select(b => (byte)b)], 3);
        _http.DefaultRequestHeaders.Add("X-Forwarded-For", $"10.{ip[0]}.{ip[1]}.{ip[2]}");
    }

    public CookieContainer Cookies { get; }

    public string? SessionCookie => Cookies.GetCookies(_http.BaseAddress!)["__Host-glossodos"]?.Value;

    public Task<HttpResponseMessage> GetAsync(string path) => _http.GetAsync(path, TestContext.Current.CancellationToken);

    /// <summary>A GET in a UI language, like the Angular build for that locale.</summary>
    public Task<HttpResponseMessage> GetAsync(string path, string language)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.AcceptLanguage.ParseAdd(language);
        return _http.SendAsync(request, TestContext.Current.CancellationToken);
    }

    public Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? body = null, bool csrf = true, string? language = null)
    {
        var request = new HttpRequestMessage(method, path);
        if (language is not null)
        {
            request.Headers.AcceptLanguage.ParseAdd(language);
        }

        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        if (csrf)
        {
            request.Headers.Add("X-Glossodos-CSRF", "1");
        }

        return _http.SendAsync(request, TestContext.Current.CancellationToken);
    }

    public Task<HttpResponseMessage> PostAsync(string path, object? body = null, bool csrf = true, string? language = null) =>
        SendAsync(HttpMethod.Post, path, body, csrf, language);

    public Task<HttpResponseMessage> RegisterAsync(string email, string password = "correct horse", string name = "Linh Tran") =>
        PostAsync("/api/auth/register", new { email, password, displayName = name, uiLanguage = "vi", nativeLanguage = "vi" });

    public Task<HttpResponseMessage> LoginAsync(string email, string password, bool remember = true) =>
        PostAsync("/api/auth/login", new { email, password, remember });

    public void Dispose() => _http.Dispose();

    public static string NewEmail() => $"user-{Guid.NewGuid():N}@example.com";

    [GeneratedRegex(@"token=([^&\s]+)")]
    public static partial Regex ResetToken();
}

public static class ResponseExtensions
{
    /// <summary>The body as JSON; buffered, so it can be read more than once.</summary>
    public static async Task<JsonElement> JsonAsync(this HttpResponseMessage response)
    {
        await response.Content.LoadIntoBufferAsync(TestContext.Current.CancellationToken);
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).RootElement;
    }

    /// <summary>The problem details' <c>code</c> extension.</summary>
    public static async Task<string?> CodeAsync(this HttpResponseMessage response) =>
        (await response.JsonAsync()).TryGetProperty("code", out var code) ? code.GetString() : null;
}
