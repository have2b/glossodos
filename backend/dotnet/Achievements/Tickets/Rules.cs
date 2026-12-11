namespace Achievements.Tickets;

/// <summary>Something that happened to a learner, as the rules see it (one per consumed event).</summary>
public abstract record Fact;

/// <summary>A lesson was finished. <see cref="LocalTime"/> is on the learner's clock.</summary>
public sealed record LessonDone(string CourseId, int Correct, int Total, int NewWords, DateTimeOffset LocalTime) : Fact;

public sealed record ExamDone(string CourseId, bool Passed, DateTimeOffset LocalTime) : Fact;

public sealed record ReviewDone(DateTimeOffset LocalTime) : Fact;

public sealed record DailyXp(DateOnly Date, int Xp) : Fact;

public sealed record GoalReached(DateOnly Date) : Fact;

public sealed record StreakNow(int Current) : Fact;

public sealed record LineFinished(string CourseId) : Fact;

/// <summary>
/// The ticket rules. Each fact updates the learner's counters and returns the tickets whose rule is
/// met now (earned or not; the caller awards the ones not yet earned). Pure, so every rule is
/// unit-tested without a database.
/// </summary>
public static class Rules
{
    public const string Lessons = "lessons";
    public const string EarlyLessons = "lessons-before-8";
    public const string ExamsPassed = "exams-passed";
    public const string Words = "words-met";
    public const string CoursePrefix = "course:";
    public const string LastActive = "last-active";
    public const string ReviewDay = "review-day";
    public const string ReviewsThatDay = "reviews-that-day";
    public const string GoalLast = "goal-last";
    public const string GoalRun = "goal-run";

    /// <summary>Lessons finished before this local hour count for Early train.</summary>
    public const int EarlyHour = 8;

    public static IReadOnlyList<string> Apply(IDictionary<string, long> counters, Fact fact)
    {
        var met = new List<string>();
        void Check(bool condition, string code)
        {
            if (condition)
            {
                met.Add(code);
            }
        }

        switch (fact)
        {
            case LessonDone lesson:
                Active(counters, lesson.LocalTime, met);
                Check(Add(counters, Lessons) >= Tickets.Get(Tickets.FirstStation).Threshold, Tickets.FirstStation);
                if (lesson.LocalTime.Hour < EarlyHour)
                {
                    Check(Add(counters, EarlyLessons) >= Tickets.Get(Tickets.EarlyTrain).Threshold, Tickets.EarlyTrain);
                }

                Check(Add(counters, Words, lesson.NewWords) >= Tickets.Get(Tickets.WordCollector).Threshold, Tickets.WordCollector);
                Check(lesson.Total > 0 && lesson.Correct == lesson.Total, Tickets.PerfectRun);
                counters[CoursePrefix + lesson.CourseId] = 1;
                Check(counters.Keys.Count(k => k.StartsWith(CoursePrefix, StringComparison.Ordinal)) >= Tickets.Get(Tickets.TwoLines).Threshold, Tickets.TwoLines);
                break;

            case ExamDone exam:
                Active(counters, exam.LocalTime, met);
                if (exam.Passed)
                {
                    Check(Add(counters, ExamsPassed) >= Tickets.Get(Tickets.Interchange3).Threshold, Tickets.Interchange3);
                }

                break;

            case ReviewDone review:
                Active(counters, review.LocalTime, met);
                var day = DayNumber(DateOnly.FromDateTime(review.LocalTime.DateTime));
                var counted = counters.TryGetValue(ReviewDay, out var last) ? last : long.MinValue;
                if (day > counted)
                {
                    counters[ReviewDay] = day;
                    counters[ReviewsThatDay] = 0;
                }

                // A late review from an earlier day doesn't count towards today.
                if (day >= counted)
                {
                    Check(Add(counters, ReviewsThatDay) >= Tickets.Get(Tickets.ReviewStreak).Threshold, Tickets.ReviewStreak);
                }

                break;

            case DailyXp xp:
                Check(xp.Xp >= Tickets.Get(Tickets.RushHour).Threshold, Tickets.RushHour);
                break;

            case GoalReached goal:
                var date = DayNumber(goal.Date);
                var previous = counters.TryGetValue(GoalLast, out var p) ? p : long.MinValue;
                if (date == previous + 1)
                {
                    counters[GoalRun] = counters.TryGetValue(GoalRun, out var run) ? run + 1 : 1;
                    counters[GoalLast] = date;
                }
                else if (date > previous)
                {
                    counters[GoalRun] = 1;
                    counters[GoalLast] = date;
                }

                Check(counters.TryGetValue(GoalRun, out var goalRun) && goalRun >= Tickets.Get(Tickets.GoalWeek).Threshold, Tickets.GoalWeek);
                break;

            case StreakNow streak:
                Check(streak.Current >= Tickets.Get(Tickets.NightLine).Threshold, Tickets.NightLine);
                break;

            case LineFinished:
                met.Add(Tickets.Terminus);
                break;
        }

        return met;
    }

    /// <summary>Practice on a day: Comeback when the last practice was a week or more before.</summary>
    private static void Active(IDictionary<string, long> counters, DateTimeOffset localTime, List<string> met)
    {
        var day = DayNumber(DateOnly.FromDateTime(localTime.DateTime));
        if (counters.TryGetValue(LastActive, out var last))
        {
            if (day - last >= Tickets.Get(Tickets.Comeback).Threshold)
            {
                met.Add(Tickets.Comeback);
            }

            counters[LastActive] = Math.Max(last, day);
        }
        else
        {
            counters[LastActive] = day;
        }
    }

    private static long Add(IDictionary<string, long> counters, string key, long by = 1) =>
        counters[key] = (counters.TryGetValue(key, out var value) ? value : 0) + by;

    private static long DayNumber(DateOnly date) => date.DayNumber;
}
