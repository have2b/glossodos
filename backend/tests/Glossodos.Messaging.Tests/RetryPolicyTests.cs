namespace Glossodos.Messaging.Tests;

public sealed class RetryPolicyTests
{
    [Fact]
    public void RetriesSlowDownThenDeadLetter()
    {
        var delays = Enumerable.Range(1, RetryPolicy.MaxDeliveries - 1)
            .Select(d => RetryPolicy.AfterFailure(d))
            .ToList();

        Assert.All(delays, d => Assert.NotNull(d));
        Assert.Equal(TimeSpan.FromSeconds(2), delays[0]);
        Assert.Equal(RetryPolicy.LongestDelay, delays[^1]);
        Assert.True(delays.Zip(delays.Skip(1)).All(p => p.First < p.Second), "delays grow");

        Assert.Null(RetryPolicy.AfterFailure(RetryPolicy.MaxDeliveries));
        Assert.Null(RetryPolicy.AfterFailure(RetryPolicy.MaxDeliveries + 5));
    }

    [Fact]
    public void AMissingDeliveryCountCountsAsTheFirst() =>
        Assert.Equal(RetryPolicy.AfterFailure(1), RetryPolicy.AfterFailure(0));

    [Theory]
    [InlineData(0, 1)]
    [InlineData(1, 2)]
    [InlineData(3, 8)]
    [InlineData(5, 30)]
    [InlineData(40, 30)]
    public void TheRelayBacksOffUpToThirtySeconds(int failures, int seconds) =>
        Assert.Equal(TimeSpan.FromSeconds(seconds), RetryPolicy.RelayBackoff(TimeSpan.FromSeconds(1), failures));

    [Fact]
    public void DeadLetterSubjectsNameTheConsumer() =>
        Assert.Equal("glossodos.dlq.learner-identity", Subjects.DeadLetterFor("learner-identity"));
}
