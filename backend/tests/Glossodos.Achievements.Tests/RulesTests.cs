using Achievements.Tickets;

namespace Glossodos.Achievements.Tests;

public sealed class RulesTests
{
    private static readonly DateTimeOffset Morning = new(2026, 12, 11, 7, 30, 0, TimeSpan.FromHours(7));
    private static readonly DateTimeOffset Evening = new(2026, 12, 11, 19, 30, 0, TimeSpan.FromHours(7));

    private static LessonDone Lesson(DateTimeOffset at, int correct = 4, int total = 5, int words = 8, string course = "de-a1") =>
        new(course, correct, total, words, at);

    [Fact]
    public void TwelveTicketsInOrder()
    {
        Assert.Equal(12, Tickets.All.Count);
        Assert.Equal(Enumerable.Range(1, 12), Tickets.All.Select(t => t.Ordinal));
        Assert.Equal(12, Tickets.All.Select(t => t.Code).Distinct().Count());
    }

    [Fact]
    public void TheFirstLessonIsTheFirstStation()
    {
        var counters = new Dictionary<string, long>();

        Assert.Contains(Tickets.FirstStation, Rules.Apply(counters, Lesson(Evening)));
        Assert.Equal(1, counters[Rules.Lessons]);
    }

    [Fact]
    public void FiveLessonsBeforeEightOnTheLearnersClock()
    {
        var counters = new Dictionary<string, long>();
        for (var i = 0; i < 4; i++)
        {
            Assert.DoesNotContain(Tickets.EarlyTrain, Rules.Apply(counters, Lesson(Morning.AddDays(i))));
        }

        // 08:00 local is too late, even though it is 01:00 UTC.
        Assert.DoesNotContain(Tickets.EarlyTrain, Rules.Apply(counters, Lesson(new DateTimeOffset(2026, 12, 20, 8, 0, 0, TimeSpan.FromHours(7)))));
        Assert.Contains(Tickets.EarlyTrain, Rules.Apply(counters, Lesson(Morning.AddDays(5))));
    }

    [Fact]
    public void ThreePassedExams()
    {
        var counters = new Dictionary<string, long>();
        Rules.Apply(counters, new ExamDone("de-a1", true, Evening));
        Rules.Apply(counters, new ExamDone("de-a1", false, Evening));
        Assert.DoesNotContain(Tickets.Interchange3, Rules.Apply(counters, new ExamDone("de-a1", true, Evening)));
        Assert.Contains(Tickets.Interchange3, Rules.Apply(counters, new ExamDone("de-a1", true, Evening)));
    }

    [Fact]
    public void AHundredWordsAndAPerfectRun()
    {
        var counters = new Dictionary<string, long>();
        var met = Enumerable.Range(0, 10).Select(i => Rules.Apply(counters, Lesson(Evening, words: 10))).ToList();

        Assert.DoesNotContain(Tickets.WordCollector, met[8]);
        Assert.Contains(Tickets.WordCollector, met[9]);
        Assert.DoesNotContain(Tickets.PerfectRun, met[0]);
        Assert.Contains(Tickets.PerfectRun, Rules.Apply(counters, Lesson(Evening, correct: 5, total: 5)));
        Assert.DoesNotContain(Tickets.PerfectRun, Rules.Apply(counters, Lesson(Evening, correct: 0, total: 0)));
    }

    [Fact]
    public void TwoLinesNeedTwoCourses()
    {
        var counters = new Dictionary<string, long>();
        Rules.Apply(counters, Lesson(Evening));
        Assert.DoesNotContain(Tickets.TwoLines, Rules.Apply(counters, Lesson(Evening)));
        Assert.Contains(Tickets.TwoLines, Rules.Apply(counters, Lesson(Evening, course: "en-b1")));
    }

    [Fact]
    public void FiftyReviewsOnOneLocalDay()
    {
        var counters = new Dictionary<string, long>();
        for (var i = 0; i < 49; i++)
        {
            Assert.DoesNotContain(Tickets.ReviewStreak, Rules.Apply(counters, new ReviewDone(Evening)));
        }

        // The next day starts again from one; a late review from yesterday doesn't count today.
        Assert.DoesNotContain(Tickets.ReviewStreak, Rules.Apply(counters, new ReviewDone(Evening.AddDays(1))));
        Rules.Apply(counters, new ReviewDone(Evening));
        Assert.Equal(1, counters[Rules.ReviewsThatDay]);

        var fresh = new Dictionary<string, long>();
        var met = Enumerable.Range(0, 50).Select(_ => Rules.Apply(fresh, new ReviewDone(Morning))).ToList().Last();
        Assert.Contains(Tickets.ReviewStreak, met);
    }

    [Fact]
    public void ProgressFactsForRushHourNightLineAndTerminus()
    {
        var counters = new Dictionary<string, long>();

        Assert.Empty(Rules.Apply(counters, new DailyXp(new DateOnly(2026, 12, 11), 99)));
        Assert.Equal([Tickets.RushHour], Rules.Apply(counters, new DailyXp(new DateOnly(2026, 12, 11), 100)));
        Assert.Empty(Rules.Apply(counters, new StreakNow(6)));
        Assert.Equal([Tickets.NightLine], Rules.Apply(counters, new StreakNow(7)));
        Assert.Equal([Tickets.Terminus], Rules.Apply(counters, new LineFinished("de-a1")));
    }

    [Fact]
    public void SevenGoalsInARow()
    {
        var counters = new Dictionary<string, long>();
        var day = new DateOnly(2026, 12, 1);
        for (var i = 0; i < 6; i++)
        {
            Assert.Empty(Rules.Apply(counters, new GoalReached(day.AddDays(i))));
        }

        // A repeated day changes nothing; a gap starts a new run.
        Assert.Empty(Rules.Apply(counters, new GoalReached(day.AddDays(5))));
        Assert.Equal(6, counters[Rules.GoalRun]);
        Assert.Empty(Rules.Apply(counters, new GoalReached(day.AddDays(8))));
        Assert.Equal(1, counters[Rules.GoalRun]);

        var run = new Dictionary<string, long>();
        var met = Enumerable.Range(0, 7).Select(i => Rules.Apply(run, new GoalReached(day.AddDays(i)))).ToList().Last();
        Assert.Equal([Tickets.GoalWeek], met);
    }

    [Fact]
    public void ComebackAfterAWeekAway()
    {
        var counters = new Dictionary<string, long>();
        Rules.Apply(counters, Lesson(Evening));

        Assert.DoesNotContain(Tickets.Comeback, Rules.Apply(counters, new ReviewDone(Evening.AddDays(6))));
        Assert.Contains(Tickets.Comeback, Rules.Apply(counters, new ExamDone("de-a1", false, Evening.AddDays(13))));
        // An old event arriving late doesn't move the last active day back.
        Rules.Apply(counters, Lesson(Evening.AddDays(-30)));
        Assert.DoesNotContain(Tickets.Comeback, Rules.Apply(counters, Lesson(Evening.AddDays(14))));
    }
}
