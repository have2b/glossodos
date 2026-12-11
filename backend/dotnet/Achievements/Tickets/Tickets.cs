namespace Achievements.Tickets;

/// <summary>
/// A ticket and what earns it. Names and descriptions are UI text, translated in the app by
/// <see cref="Code"/>; <see cref="Icon"/> is a Lucide icon name.
/// </summary>
public sealed record TicketDefinition(string Code, string Icon, string Rule, int Threshold, int Ordinal);

public static class Tickets
{
    public const string FirstStation = "first-station";
    public const string Interchange3 = "interchange-3";
    public const string EarlyTrain = "early-train";
    public const string RushHour = "rush-hour";
    public const string NightLine = "night-line";
    public const string Terminus = "terminus";
    public const string WordCollector = "word-collector";
    public const string PerfectRun = "perfect-run";
    public const string ReviewStreak = "review-streak";
    public const string GoalWeek = "goal-week";
    public const string TwoLines = "two-lines";
    public const string Comeback = "comeback";

    /// <summary>The twelve tickets, in the order the Profile page shows them.</summary>
    public static readonly IReadOnlyList<TicketDefinition> All =
    [
        new(FirstStation, "train-front", "lessons", 1, 1),
        new(Interchange3, "git-merge", "exams-passed", 3, 2),
        new(EarlyTrain, "sunrise", "lessons-before-8", 5, 3),
        new(RushHour, "zap", "xp-in-a-day", 100, 4),
        new(NightLine, "moon-star", "streak-days", 7, 5),
        new(Terminus, "flag", "lines-finished", 1, 6),
        new(WordCollector, "book-a", "words-met", 100, 7),
        new(PerfectRun, "sparkles", "perfect-lessons", 1, 8),
        new(ReviewStreak, "layers", "reviews-in-a-day", 50, 9),
        new(GoalWeek, "target", "goal-days-in-a-row", 7, 10),
        new(TwoLines, "route", "lines-practised", 2, 11),
        new(Comeback, "undo-2", "days-away", 7, 12),
    ];

    public static TicketDefinition Get(string code) => All.Single(t => t.Code == code);
}
