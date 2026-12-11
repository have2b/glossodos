using System.Net;

namespace Gateway.Wake;

/// <summary>One service's health as the gateway saw it.</summary>
public sealed record ServiceStatus(string Name, bool Up, int? Code);

/// <summary><c>ok</c> when every service answered its <c>/health</c>, else <c>degraded</c>.</summary>
public sealed record StatusReport(string Status, IReadOnlyList<ServiceStatus> Services, DateTimeOffset CheckedAt)
{
    public bool Ok => Status == "ok";
}

/// <summary>
/// Backs <c>GET /api/status</c>: asks every service's <c>/health</c> at once, each with a short timeout and
/// no retries, so a sleeping service shows as down instead of holding the answer for a minute. The report
/// is reused for <see cref="CacheFor"/>, so the anonymous endpoint can't be used to multiply traffic.
/// </summary>
public sealed class StatusProbe(IHttpClientFactory clients, Waker waker, TimeProvider time)
{
    public const string Client = "status";

    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(5);

    public static readonly TimeSpan CacheFor = TimeSpan.FromSeconds(10);

    private readonly SemaphoreSlim gate = new(1, 1);
    private StatusReport? last;

    public async Task<StatusReport> CheckAsync(CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            if (last is not null && time.GetUtcNow() - last.CheckedAt < CacheFor)
            {
                return last;
            }

            var http = clients.CreateClient(Client);
            var services = await Task.WhenAll(waker.Services.Select(service => ProbeAsync(http, service, ct)));
            last = new StatusReport(services.All(s => s.Up) ? "ok" : "degraded", services, time.GetUtcNow());
            return last;
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task<ServiceStatus> ProbeAsync(HttpClient http, string service, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(Timeout);
        try
        {
            using var response = await http.GetAsync($"https+http://{service}/health", timeout.Token);
            return new ServiceStatus(service, response.StatusCode == HttpStatusCode.OK, (int)response.StatusCode);
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !ct.IsCancellationRequested)
        {
            return new ServiceStatus(service, false, null);
        }
    }
}
