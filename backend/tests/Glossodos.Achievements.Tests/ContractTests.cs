using System.Text.Json;
using Achievements.Events;
using Achievements.Tickets;
using Glossodos.Messaging;

namespace Glossodos.Achievements.Tests;

public sealed class ContractTests
{
    private static JsonElement Schema(string file)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "../../../../../contracts/events", file);
        return JsonDocument.Parse(File.ReadAllText(path)).RootElement;
    }

    [Fact]
    public void TicketEarnedMatchesItsSchema()
    {
        var schema = Schema("achievements/ticket-earned.v1.json");
        var json = JsonSerializer.SerializeToElement(
            new TicketEarned(Guid.NewGuid(), Tickets.FirstStation, DateTimeOffset.UnixEpoch), EventEnvelope.JsonOptions);

        var properties = schema.GetProperty("properties").EnumerateObject().Select(p => p.Name).ToList();
        Assert.Equal(properties.Order(), json.EnumerateObject().Select(p => p.Name).Order());
        var codes = schema.GetProperty("properties").GetProperty("code").GetProperty("enum").EnumerateArray().Select(c => c.GetString());
        Assert.Equal(Tickets.All.Select(t => t.Code), codes);
    }

    /// <summary>Every field achievements reads is one the producer's schema requires.</summary>
    [Theory]
    [InlineData(typeof(LessonCompleted), "practice/lesson-completed.v1.json")]
    [InlineData(typeof(ExamFinished), "practice/exam-finished.v1.json")]
    [InlineData(typeof(CardReviewed), "review/card-reviewed.v1.json")]
    [InlineData(typeof(DailyXpChanged), "progress/daily-xp-changed.v1.json")]
    [InlineData(typeof(DailyGoalReached), "progress/daily-goal-reached.v1.json")]
    [InlineData(typeof(StreakChanged), "progress/streak-changed.v1.json")]
    [InlineData(typeof(CourseCompleted), "learner/course-completed.v1.json")]
    [InlineData(typeof(AccountDeleted), "identity/account-deleted.v1.json")]
    public void ReadsOnlyRequiredFields(Type type, string file)
    {
        var required = Schema(file).GetProperty("required").EnumerateArray().Select(r => r.GetString()!).ToHashSet();
        var read = type.GetProperties(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance)
            .Where(p => p.DeclaringType == type)
            .Select(p => JsonNamingPolicy.CamelCase.ConvertName(p.Name));

        var extra = read.Except(required).ToList();
        Assert.True(extra.Count == 0, $"Not required by {file}: {string.Join(", ", extra)}");
    }
}
