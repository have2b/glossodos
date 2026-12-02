using System.Text.Json;

namespace Glossodos.Messaging.Tests;

public sealed class NamingAndEnvelopeTests
{
    [Fact]
    public void SubjectsFollowTheSharedConvention()
    {
        Assert.Equal("glossodos.learner.ping.v1", Subjects.For("learner.ping", 1));
        Assert.Equal("GLOSSODOS_LEARNER", Subjects.StreamFor("learner"));
        Assert.Equal("glossodos.learner.>", Subjects.AllFor("learner"));
    }

    [Fact]
    public void CreateTakesTypeAndVersionFromTheEvent()
    {
        var at = new DateTimeOffset(2026, 12, 3, 10, 0, 0, TimeSpan.Zero);
        var envelope = EventEnvelope.Create(new TestEvent("hi"), at, traceparent: "00-abc-def-01");

        Assert.Equal("learner.test", envelope.Type);
        Assert.Equal(2, envelope.Version);
        Assert.Equal("glossodos.learner.test.v2", envelope.Subject);
        Assert.Equal(7, envelope.Id.Version);
        Assert.Equal(at, envelope.OccurredAt);
        Assert.Equal("hi", envelope.DataAs<TestEvent>().Message);
    }

    [Fact]
    public void JsonUsesTheCamelCaseWireFormatSharedWithRust()
    {
        var envelope = EventEnvelope.Create(new TestEvent("hi"), DateTimeOffset.UnixEpoch);

        using var json = JsonDocument.Parse(envelope.ToJson());
        var keys = json.RootElement.EnumerateObject().Select(p => p.Name).ToArray();

        Assert.Equal(["id", "type", "version", "occurredAt", "userId", "traceparent", "data"], keys);
        Assert.Equal("hi", json.RootElement.GetProperty("data").GetProperty("message").GetString());
    }

    [Fact]
    public void JsonRoundTrips()
    {
        var envelope = EventEnvelope.Create(new TestEvent("hi"), DateTimeOffset.UnixEpoch, Guid.NewGuid(), "00-a-b-01");

        var back = EventEnvelope.FromJson(envelope.ToJson());

        Assert.Equal(envelope.Id, back.Id);
        Assert.Equal(envelope.UserId, back.UserId);
        Assert.Equal(envelope.Traceparent, back.Traceparent);
        Assert.Equal("hi", back.DataAs<TestEvent>().Message);
    }
}
