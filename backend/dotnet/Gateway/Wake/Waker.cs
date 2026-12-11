namespace Gateway.Wake;

/// <summary>
/// Render's free plan puts a service to sleep after 15 minutes without traffic, and waking it takes up to a
/// minute. <c>POST /api/wake</c> pings the <c>/health</c> of every service the gateway knows (the
/// <c>services</c> configuration section), all at once, so they wake together when someone opens the app
/// instead of one by one as pages need them. The app calls it on start and every few minutes while visible.
/// </summary>
public sealed class Waker(
    IHttpClientFactory clients,
    IConfiguration configuration,
    TimeProvider time,
    ILogger<Waker> logger)
{
    public const string Client = "wake";

    /// <summary>However many tabs ask, the services are pinged at most this often.</summary>
    public static readonly TimeSpan MinInterval = TimeSpan.FromMinutes(1);

    private long lastStartTicks;

    /// <summary>The services to wake: identity, catalog, learner, progress, practice, review, achievements, notifications.</summary>
    public IReadOnlyList<string> Services =>
        configuration.GetSection("services").GetChildren().Select(s => s.Key).Order().ToArray();

    /// <summary>Starts a round of pings, unless one started less than <see cref="MinInterval"/> ago (then null).</summary>
    public Task? TryStart(CancellationToken stopping)
    {
        var now = time.GetUtcNow().UtcTicks;
        var last = Interlocked.Read(ref lastStartTicks);
        if (now - last < MinInterval.Ticks || Interlocked.CompareExchange(ref lastStartTicks, now, last) != last)
        {
            return null;
        }

        return Task.Run(() => PingAllAsync(stopping), stopping);
    }

    private async Task PingAllAsync(CancellationToken stopping)
    {
        var http = clients.CreateClient(Client);
        await Task.WhenAll(Services.Select(async service =>
        {
            try
            {
                using var response = await http.GetAsync($"https+http://{service}/health", stopping);
                logger.LogInformation("Woke {Service}: {Status}", service, (int)response.StatusCode);
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException or Polly.ExecutionRejectedException)
            {
                logger.LogWarning("Waking {Service} failed: {Message}", service, e.Message);
            }
        }));
    }
}
