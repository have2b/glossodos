using Gateway.Lines;

namespace Gateway.Aggregates;

// GET /api/shell

public sealed record NextLevel(string Level, int Stops, CourseRef Course);

/// <summary>
/// What the app shell shows. Parts whose service didn't answer are null and named in <see cref="Missing"/>.
/// <see cref="NewTickets"/> are tickets earned but not shown yet: the app toasts them, then marks them seen.
/// </summary>
public sealed record ShellView(
    string Name, int? StreakDays, int? ReviewDue, NextLevel? NextLevel, IReadOnlyList<NewTicket>? NewTickets, IReadOnlyList<string> Missing);

public sealed record NewTicket(string Code, string Icon);

// GET /api/profile

public sealed record PassView(string Number, DateOnly Since);

/// <summary>Each stat is null when its service didn't answer.</summary>
public sealed record ProfileStats(int? Streak, int? Interchanges, long? TotalXp);

public sealed record TicketItem(string Code, string Icon, DateTimeOffset? EarnedAt);

/// <summary>Every ticket in the catalogue's order; <see cref="TicketItem.EarnedAt"/> is null until earned.</summary>
public sealed record ProfileTickets(IReadOnlyList<TicketItem> Items, int Earned, int Total);

public sealed record SignInMethodsView(bool Password, IReadOnlyList<IdentityPasskey> Passkeys);

/// <summary>
/// The Profile page: the pass, stats, tickets, settings and sign-in methods. <see cref="NextReminder"/> is
/// when the next reminder email is scheduled to go; null when none is, or notifications didn't answer.
/// </summary>
public sealed record ProfileView(
    string Name,
    string? Email,
    string? NativeLanguage,
    PassView? Pass,
    IReadOnlyList<CourseRef>? Courses,
    ProfileStats Stats,
    ProfileTickets? Tickets,
    LearnerSettings? Settings,
    SignInMethodsView? SignInMethods,
    DateTimeOffset? NextReminder,
    IReadOnlyList<string> Missing);

// GET /api/home

/// <summary><c>interchangeSoon</c> (with <see cref="Stations"/>) or <c>keepStreak</c>; the app writes the sentence.</summary>
public sealed record Motivation(string Kind, int? Stations);

/// <summary><see cref="Salutation"/> is in the course language ("Guten Morgen"): lesson content, not UI text.</summary>
public sealed record Greeting(DateOnly Date, string Salutation, string FirstName, Motivation Motivation);

public sealed record NextStationInfo(string Id, string Name, string Translation, int Minutes, int NewWords);

public sealed record Interchange(string Name, int Stops);

public sealed record NextStation(CourseRef Course, int Zone, NextStationInfo Station, IReadOnlyList<TrackStop> Track, int Current, Interchange? Interchange);

public sealed record DailyGoal(int Xp, int Target, IReadOnlyList<ProgressWeekDay> Week);

public sealed record ReviewDue(int Due, int Review, int New, int Minutes);

public sealed record WordOfDay(
    string Id,
    CourseRef? Course,
    string? Article,
    string Word,
    string? Ipa,
    string? Translation,
    string? Example,
    string? ExampleTranslation,
    IReadOnlyList<CatalogWordForm> Forms,
    string? AudioUrl,
    bool? InDeck);

public sealed record EnrolledCourse(CourseRef Course, int Station, int Stations, string? Next, int Percent);

public sealed record MoreLines(IReadOnlyList<string> Examples, int Count);

public sealed record HomeLines(IReadOnlyList<EnrolledCourse> Enrolled, MoreLines More);

public sealed record HomeView(
    Greeting Greeting,
    NextStation? NextStation,
    DailyGoal? Goal,
    ReviewDue? Review,
    WordOfDay? WordOfDay,
    HomeLines? Lines,
    IReadOnlyList<ProgressXpDay>? Week,
    IReadOnlyList<string> Missing);

// GET /api/progress

public sealed record Tiles(
    int? Streak,
    int? BestStreak,
    int? Words,
    int? WordsThisWeek,
    long? Seconds,
    DateOnly? Since,
    double? Accuracy,
    double? AccuracyChange);

public sealed record LevelLine(CourseRef Course, string Level, string? NextLevel, int PercentToNext);

public sealed record SkillsView(CourseRef Course, IReadOnlyDictionary<string, int?> Scores);

/// <summary><c>slowestSkill</c>: the skill to work on; the app writes the sentence.</summary>
public sealed record Insight(string Kind, string Skill);

public sealed record ProgressView(
    Tiles Tiles,
    ProgressXp? Xp,
    IReadOnlyList<LevelLine>? Levels,
    ProgressHeatmap? Heatmap,
    SkillsView? Skills,
    Insight? Insight,
    IReadOnlyList<string> Missing);

/// <summary>Builds the views from whatever the services answered (null: that call failed).</summary>
public static class Compose
{
    /// <summary>The first word of the display name ("Linh Tran" → "Linh").</summary>
    public static string FirstName(string? name) =>
        (name ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault() ?? "";

    /// <summary>"Guten Morgen" / "Good afternoon" by the learner's local hour, in the course language.</summary>
    public static string Salutation(string language, int hour)
    {
        var part = hour switch
        {
            >= 5 and < 12 => 0,
            >= 12 and < 18 => 1,
            _ => 2,
        };
        return language switch
        {
            "de" => new[] { "Guten Morgen", "Guten Tag", "Guten Abend" }[part],
            "vi" => new[] { "Chào buổi sáng", "Chào buổi chiều", "Chào buổi tối" }[part],
            _ => new[] { "Good morning", "Good afternoon", "Good evening" }[part],
        };
    }

    /// <summary>The learner's local time, from an IANA zone; UTC when unknown.</summary>
    public static DateTimeOffset LocalNow(DateTimeOffset now, string? timezone) =>
        timezone is not null && TimeZoneInfo.TryFindSystemTimeZoneById(timezone, out var zone)
            ? TimeZoneInfo.ConvertTime(now, zone)
            : now;

    private sealed record Stop(CatalogStation Station, int Zone);

    private static List<Stop> Stops(CatalogMap map) =>
        [.. map.Zones.OrderBy(z => z.Number).SelectMany(z => z.Stations.OrderBy(s => s.Number).Select(s => new Stop(s, z.Number)))];

    /// <summary>"You are here" on a line: the station, up to two stops either side, and the next interchange.</summary>
    public static NextStation? NextStationOf(EnrolledLine line)
    {
        if (line.Map is null || line.Course is null)
        {
            return null;
        }

        var stops = Stops(line.Map);
        var current = line.States?.CurrentStationId ?? line.Enrollment.CurrentStationId;
        var i = stops.FindIndex(s => s.Station.Id == current);
        if (i < 0)
        {
            return null;
        }

        var from = Math.Max(0, i - 2);
        var to = Math.Min(stops.Count, i + 3);
        var track = stops[from..to].Select(s => new TrackStop(s.Station.Id, s.Station.Name, s.Station.Exam)).ToList();
        var exam = stops.FindIndex(i, s => s.Station.Exam);
        var station = stops[i];
        return new NextStation(
            CourseRef.From(line.Course),
            station.Zone,
            new NextStationInfo(station.Station.Id, station.Station.Name, station.Station.Subtitle, station.Station.Minutes, station.Station.NewWords),
            track,
            i - from,
            exam < 0 ? null : new Interchange(stops[exam].Station.Name, exam - i));
    }

    public static EnrolledCourse? EnrolledOf(EnrolledLine line)
    {
        if (line.Course is null)
        {
            return null;
        }

        var stations = line.States?.Summary.Stations ?? line.Course.Stations;
        var done = line.States?.Summary.StationsDone ?? 0;
        var next = line.Map is null
            ? null
            : Stops(line.Map).FirstOrDefault(s => s.Station.Id == (line.States?.CurrentStationId ?? line.Enrollment.CurrentStationId))?.Station.Name;
        return new EnrolledCourse(
            CourseRef.From(line.Course),
            Math.Min(done + 1, Math.Max(stations, 1)),
            stations,
            next,
            Percent(done, stations));
    }

    public static int Percent(int part, int whole) => whole <= 0 ? 0 : (int)Math.Round(100.0 * part / whole);

    public static ShellView Shell(
        string? sessionName,
        LearnerMe? me,
        ProgressSummary? progress,
        ReviewSummary? review,
        EnrolledLine? active,
        IReadOnlyList<AchievementsTicket>? newTickets,
        IReadOnlyList<string> missing)
    {
        NextLevel? next = null;
        if (active is { Course: { NextLevel: { } level } course, States: { } states })
        {
            next = new NextLevel(level, states.Summary.StopsToNextLevel, CourseRef.From(course));
        }

        return new ShellView(
            me?.DisplayName ?? sessionName ?? "",
            progress?.Streak,
            review is null ? null : review.DueReview + review.DueNew,
            next,
            newTickets?.Select(t => new NewTicket(t.Code, t.Icon)).ToList(),
            missing);
    }

    public static ProfileView Profile(
        string? sessionName,
        LearnerMe? me,
        IdentityMe? identity,
        IReadOnlyList<LearnerEnrollment>? enrollments,
        IReadOnlyList<CatalogCourseInfo>? courses,
        IReadOnlyList<LearnerStates?>? states,
        ProgressSummary? progress,
        AchievementsTickets? tickets,
        LearnerSettings? settings,
        IdentityMethods? methods,
        NotificationsReminders? reminders,
        IReadOnlyList<string> missing)
    {
        // Enrollments are most recently active first; a course catalog doesn't know about is left out.
        var enrolled = enrollments is null || courses is null
            ? null
            : enrollments.Select(e => courses.FirstOrDefault(c => c.Id == e.CourseId)).OfType<CatalogCourseInfo>().Select(CourseRef.From).ToList();
        int? interchanges = states is null || states.Any(s => s is null) ? null : states.Sum(s => s!.Summary.InterchangesPassed);

        return new ProfileView(
            me?.DisplayName ?? identity?.Name ?? sessionName ?? "",
            identity?.Email,
            me?.NativeLanguage ?? identity?.NativeLanguage,
            me is null ? null : new PassView(me.PassNumber, DateOnly.FromDateTime(me.Since.UtcDateTime)),
            enrolled,
            new ProfileStats(progress?.Streak, interchanges, progress?.TotalXp),
            tickets is null
                ? null
                : new ProfileTickets([.. tickets.Tickets.Select(t => new TicketItem(t.Code, t.Icon, t.EarnedAt))], tickets.Earned, tickets.Total),
            settings,
            methods is null ? null : new SignInMethodsView(methods.Password, methods.Passkeys),
            reminders is { Enabled: true, Next: [var next, ..] } ? next.SendAt : null,
            missing);
    }

    public static HomeView Home(
        DateTimeOffset localNow,
        string? sessionName,
        LearnerMe? me,
        IReadOnlyList<EnrolledLine>? lines,
        IReadOnlyList<CatalogCourseInfo>? courses,
        ProgressSummary? progress,
        ProgressXp? week,
        ReviewSummary? review,
        CatalogWordOfTheDay? wordOfTheDay,
        bool? inDeck,
        IReadOnlyList<string> missing)
    {
        var active = lines?.FirstOrDefault();
        var next = active is null ? null : NextStationOf(active);
        var language = active?.Course?.TargetLanguage ?? "en";
        var motivation = next?.Interchange is { Stops: > 0 and <= 3 } soon
            ? new Motivation("interchangeSoon", soon.Stops)
            : new Motivation("keepStreak", null);

        HomeLines? homeLines = null;
        if (lines is not null && courses is not null)
        {
            var enrolledIds = lines.Select(l => l.Enrollment.CourseId).ToHashSet();
            var others = courses.Where(c => !enrolledIds.Contains(c.Id)).ToList();
            homeLines = new HomeLines(
                [.. lines.Select(EnrolledOf).OfType<EnrolledCourse>()],
                new MoreLines([.. others.Take(3).Select(c => $"{c.Name} {c.Level}")], others.Count));
        }

        WordOfDay? word = null;
        if (wordOfTheDay?.Word is { } w)
        {
            var course = courses?.FirstOrDefault(c => c.TargetLanguage == w.Language);
            word = new WordOfDay(
                w.Id, course is null ? null : CourseRef.From(course), w.Article, w.Lemma, w.Ipa, w.Translation,
                w.Example?.Text, w.Example?.Translation, w.Forms, w.AudioUrl, inDeck);
        }

        return new HomeView(
            new Greeting(
                progress?.Today ?? DateOnly.FromDateTime(localNow.DateTime),
                Salutation(language, localNow.Hour),
                FirstName(me?.DisplayName ?? sessionName),
                motivation),
            next,
            progress is null ? null : new DailyGoal(progress.TodayXp, progress.Goal, progress.Week),
            review is null ? null : new ReviewDue(review.DueReview + review.DueNew, review.DueReview, review.DueNew, review.EstimatedMinutes),
            word,
            homeLines,
            week?.Days,
            missing);
    }

    public static ProgressView Progress(
        ProgressSummary? summary,
        ProgressXp? xp,
        ProgressHeatmap? heatmap,
        ProgressAccuracy? accuracy,
        ReviewSummary? review,
        IReadOnlyList<EnrolledLine>? lines,
        ProgressSkills? skills,
        IReadOnlyList<string> missing)
    {
        var tiles = new Tiles(
            summary?.Streak,
            summary?.BestStreak,
            review?.Learned,
            review?.LearnedThisWeek,
            summary?.TotalSeconds,
            summary?.Since,
            accuracy?.Accuracy,
            accuracy is { Accuracy: { } now, Previous: { } before } ? Math.Round(now - before, 1) : null);

        var levels = lines?
            .Where(l => l.Course is not null)
            .Select(l => new LevelLine(
                CourseRef.From(l.Course!),
                l.Course!.Level,
                l.Course.NextLevel,
                Percent(l.States?.Summary.StationsDone ?? 0, l.States?.Summary.Stations ?? l.Course.Stations)))
            .ToList();

        var active = lines?.FirstOrDefault();
        SkillsView? skillsView = null;
        Insight? insight = null;
        if (skills is not null && active?.Course is { } course)
        {
            skillsView = new SkillsView(CourseRef.From(course), skills.Scores);
            var known = skills.Scores.Where(s => s.Value is not null).ToList();
            // Worth a hint only once a few skills have scores and one lags behind.
            if (known.Count >= 2)
            {
                var slowest = known.MinBy(s => s.Value)!;
                if (known.Max(s => s.Value) - slowest.Value >= 5)
                {
                    insight = new Insight("slowestSkill", slowest.Key);
                }
            }
        }

        return new ProgressView(tiles, xp, levels, heatmap, skillsView, insight, missing);
    }
}
