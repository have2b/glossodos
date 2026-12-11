using System.Net;
using System.Net.Http.Headers;
using Gateway.Auth;
using Microsoft.Net.Http.Headers;

namespace Gateway.Aggregates;

/// <summary>The outcome of a call to a service: its value, or why there is none.</summary>
public sealed record Downstream<T>(HttpStatusCode? Status, T? Value) where T : class
{
    public bool Ok => Value is not null;

    /// <summary>The service answered 404.</summary>
    public bool NotFound => Status == HttpStatusCode.NotFound;

    /// <summary>The service refused the access token.</summary>
    public bool Unauthorized => Status == HttpStatusCode.Unauthorized;
}

/// <summary>
/// Calls a service's public API on behalf of the signed-in user (the gateway's own aggregate endpoints):
/// adds the session's access token and the browser's <c>Accept-Language</c>. Failures become a
/// <see cref="Downstream{T}"/> without a value, so aggregates can answer with what they have.
/// </summary>
public abstract class DownstreamClient(HttpClient http, ILogger logger)
{
    /// <summary>
    /// How long an aggregate waits for one part. A part that takes longer (a service still waking up)
    /// is left out and reported as missing, so the page shows the rest.
    /// </summary>
    public static readonly TimeSpan PartTimeout = TimeSpan.FromSeconds(20);

    public async Task<Downstream<T>> GetAsync<T>(HttpContext context, string path, CancellationToken ct) where T : class
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(PartTimeout);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, path);
            if (await Session.AccessTokenAsync(context) is { } token)
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            }

            var language = context.Request.Headers[HeaderNames.AcceptLanguage].ToString();
            if (language.Length > 0)
            {
                request.Headers.TryAddWithoutValidation(HeaderNames.AcceptLanguage, language);
            }

            using var response = await http.SendAsync(request, timeout.Token);
            return response.IsSuccessStatusCode
                ? new(response.StatusCode, await response.Content.ReadFromJsonAsync<T>(timeout.Token))
                : new(response.StatusCode, null);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning("GET {Path} took longer than {Timeout}", path, PartTimeout);
            return new(null, null);
        }
        catch (Exception e) when (e is HttpRequestException or Polly.ExecutionRejectedException or System.Text.Json.JsonException)
        {
            logger.LogWarning(e, "GET {Path} failed", path);
            return new(null, null);
        }
    }
}

public sealed class CatalogApi(HttpClient http, ILogger<CatalogApi> logger) : DownstreamClient(http, logger);

public sealed class LearnerApi(HttpClient http, ILogger<LearnerApi> logger) : DownstreamClient(http, logger);

public sealed class ProgressApi(HttpClient http, ILogger<ProgressApi> logger) : DownstreamClient(http, logger);

public sealed class ReviewApi(HttpClient http, ILogger<ReviewApi> logger) : DownstreamClient(http, logger);

public sealed class AchievementsApi(HttpClient http, ILogger<AchievementsApi> logger) : DownstreamClient(http, logger);

public sealed class NotificationsApi(HttpClient http, ILogger<NotificationsApi> logger) : DownstreamClient(http, logger);

public sealed class IdentityApi(HttpClient http, ILogger<IdentityApi> logger) : DownstreamClient(http, logger);
