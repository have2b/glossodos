using System.Net;
using Gateway.Wake;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace Glossodos.Gateway.Tests;

public sealed class StatusProbeTests
{
    private readonly ManualTime time = new();
    private readonly Health handler = new();
    private readonly StatusProbe probe;

    public StatusProbeTests()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["services:learner:https:0"] = "https://learner.example",
            ["services:catalog:https:0"] = "https://catalog.example",
        }).Build();
        var clients = new Clients(handler);
        probe = new StatusProbe(clients, new Waker(clients, configuration, time, NullLogger<Waker>.Instance), time);
    }

    [Fact]
    public async Task OkWhenEveryServiceAnswers()
    {
        var report = await probe.CheckAsync(TestContext.Current.CancellationToken);

        Assert.True(report.Ok);
        Assert.Equal(["catalog", "learner"], report.Services.Select(s => s.Name));
        Assert.All(report.Services, s => Assert.Equal(200, s.Code));
    }

    [Fact]
    public async Task DegradedWhenOneIsDownOrUnhealthy()
    {
        handler.Down = "learner";
        handler.Unhealthy = "catalog";

        var report = await probe.CheckAsync(TestContext.Current.CancellationToken);

        Assert.Equal("degraded", report.Status);
        Assert.Equal(new ServiceStatus("catalog", false, 503), report.Services[0]);
        Assert.Equal(new ServiceStatus("learner", false, null), report.Services[1]);
    }

    [Fact]
    public async Task ReusesAReportForTenSeconds()
    {
        await probe.CheckAsync(TestContext.Current.CancellationToken);
        time.Now += TimeSpan.FromSeconds(9);
        await probe.CheckAsync(TestContext.Current.CancellationToken);
        Assert.Equal(2, handler.Count);

        time.Now += TimeSpan.FromSeconds(1);
        await probe.CheckAsync(TestContext.Current.CancellationToken);
        Assert.Equal(4, handler.Count);
    }

    private sealed class ManualTime : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 11, 7, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Clients(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class Health : HttpMessageHandler
    {
        private int count;
        public int Count => count;
        public string? Down { get; set; }
        public string? Unhealthy { get; set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Interlocked.Increment(ref count);
            var host = request.RequestUri!.Host;
            return host == Down
                ? throw new HttpRequestException("connection refused")
                : Task.FromResult(new HttpResponseMessage(host == Unhealthy ? HttpStatusCode.ServiceUnavailable : HttpStatusCode.OK));
        }
    }
}
