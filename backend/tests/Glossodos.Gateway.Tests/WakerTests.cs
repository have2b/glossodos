using System.Collections.Concurrent;
using System.Net;
using Gateway.Wake;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace Glossodos.Gateway.Tests;

public sealed class WakerTests
{
    private readonly ManualTime time = new();
    private readonly Recorder handler = new();
    private readonly Waker waker;

    public WakerTests()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["services:learner:https:0"] = "https://learner.example",
            ["services:practice:http:0"] = "http://practice.example",
            ["services:catalog:https:0"] = "https://catalog.example",
        }).Build();
        waker = new Waker(new Clients(handler), configuration, time, NullLogger<Waker>.Instance);
    }

    [Fact]
    public async Task PingsTheHealthOfEveryServiceItKnows()
    {
        await waker.TryStart(TestContext.Current.CancellationToken)!;

        Assert.Equal(["catalog", "learner", "practice"], waker.Services);
        Assert.Equal(
            ["https+http://catalog/health", "https+http://learner/health", "https+http://practice/health"],
            handler.Requests.Order());
    }

    [Fact]
    public async Task PingsAtMostOnceAMinute()
    {
        await waker.TryStart(TestContext.Current.CancellationToken)!;
        time.Now += TimeSpan.FromSeconds(59);
        Assert.Null(waker.TryStart(TestContext.Current.CancellationToken));

        time.Now += TimeSpan.FromSeconds(1);
        await waker.TryStart(TestContext.Current.CancellationToken)!;
        Assert.Equal(6, handler.Requests.Count);
    }

    [Fact]
    public async Task AServiceThatFailsDoesNotStopTheOthers()
    {
        handler.Fail = "learner";
        await waker.TryStart(TestContext.Current.CancellationToken)!;
        Assert.Equal(3, handler.Requests.Count);
    }

    private sealed class ManualTime : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 4, 7, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Clients(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private sealed class Recorder : HttpMessageHandler
    {
        public ConcurrentQueue<string> Queue { get; } = new();
        public IReadOnlyCollection<string> Requests => Queue;
        public string? Fail { get; set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Queue.Enqueue(request.RequestUri!.ToString());
            return request.RequestUri!.Host == Fail
                ? throw new HttpRequestException("connection refused")
                : Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK));
        }
    }
}
