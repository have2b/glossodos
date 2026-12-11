using Gateway.Lines;

namespace Gateway.Aggregates;

/// <summary>
/// The pages that need several services: <c>/api/shell</c>, <c>/api/home</c>, <c>/api/progress</c> and
/// <c>/api/profile</c>.
/// Calls run in parallel; a part whose service fails or times out is null and named in <c>missing</c>.
/// Only a refused token fails the whole answer (401), so the app signs in again.
/// </summary>
public static class AggregateEndpoints
{
    public static IEndpointRouteBuilder MapAggregateEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api").RequireAuthorization().WithTags("Aggregates");
        group.MapGet("/shell", GetShellAsync).WithName("GetShell");
        group.MapGet("/home", GetHomeAsync).WithName("GetHome");
        group.MapGet("/progress", GetProgressAsync).WithName("GetProgress");
        group.MapGet("/profile", GetProfileAsync).WithName("GetProfile");
        return app;
    }

    /// <summary>Collects which services were missing and whether any refused the token.</summary>
    private sealed class Parts
    {
        private readonly SortedSet<string> missing = [];

        public bool Unauthorized { get; private set; }

        public IReadOnlyList<string> Missing => [.. missing];

        public T? Take<T>(Downstream<T> part, string service, bool notFoundIsEmpty = false) where T : class
        {
            Unauthorized |= part.Unauthorized;
            if (!part.Ok && !(notFoundIsEmpty && part.NotFound))
            {
                missing.Add(service);
            }

            return part.Value;
        }
    }

    private static async Task<T?> Maybe<T>(Task<T> task) where T : class => await task;

    private static string Query(string? timezone) =>
        string.IsNullOrEmpty(timezone) ? "" : $"timezone={Uri.EscapeDataString(timezone)}";

    private static string With(string path, string query) =>
        query.Length == 0 ? path : path.Contains('?') ? $"{path}&{query}" : $"{path}?{query}";

    /// <summary>Each enrollment with its course, map and states (round 2 of Home and Progress).</summary>
    private static async Task<IReadOnlyList<EnrolledLine>> LinesAsync(
        HttpContext http,
        CatalogApi catalog,
        LearnerApi learner,
        IReadOnlyList<LearnerEnrollment> enrollments,
        IReadOnlyList<CatalogCourseInfo>? courses,
        Parts parts,
        bool withMaps,
        CancellationToken ct)
    {
        var calls = enrollments.Select(async e =>
        {
            var id = Uri.EscapeDataString(e.CourseId);
            var statesTask = learner.GetAsync<LearnerStates>(http, $"me/courses/{id}/stations", ct);
            var mapTask = withMaps ? catalog.GetAsync<CatalogMap>(http, $"courses/{id}/map", ct) : null;
            return (Enrollment: e, States: await statesTask, Map: mapTask is null ? null : await mapTask);
        }).ToList();

        var results = await Task.WhenAll(calls);
        return [.. results.Select(r => new EnrolledLine(
            r.Enrollment,
            courses?.FirstOrDefault(c => c.Id == r.Enrollment.CourseId),
            r.Map is null ? null : parts.Take(r.Map, "catalog"),
            parts.Take(r.States, "learner")))];
    }

    private static async Task<IResult> GetShellAsync(
        string? timezone,
        HttpContext http,
        CatalogApi catalog,
        LearnerApi learner,
        ProgressApi progress,
        ReviewApi review,
        AchievementsApi achievements,
        CancellationToken ct)
    {
        var query = Query(timezone);
        var meTask = learner.GetAsync<LearnerMe>(http, "me", ct);
        var enrollmentsTask = learner.GetAsync<List<LearnerEnrollment>>(http, "me/enrollments", ct);
        var summaryTask = progress.GetAsync<ProgressSummary>(http, With("me/summary", query), ct);
        var reviewTask = review.GetAsync<ReviewSummary>(http, With("summary", query), ct);
        var coursesTask = catalog.GetAsync<List<CatalogCourseInfo>>(http, "courses", ct);
        var ticketsTask = achievements.GetAsync<List<AchievementsTicket>>(http, "me/tickets/new", ct);
        await Task.WhenAll(meTask, enrollmentsTask, summaryTask, reviewTask, coursesTask, ticketsTask);

        var parts = new Parts();
        var me = parts.Take(await meTask, "learner");
        var enrollments = parts.Take(await enrollmentsTask, "learner");
        var summary = parts.Take(await summaryTask, "progress");
        var reviewSummary = parts.Take(await reviewTask, "review");
        var courses = parts.Take(await coursesTask, "catalog");
        var newTickets = parts.Take(await ticketsTask, "achievements");

        EnrolledLine? active = null;
        if (enrollments?.FirstOrDefault() is { } first)
        {
            var lines = await LinesAsync(http, catalog, learner, [first], courses, parts, withMaps: false, ct);
            active = lines[0];
        }

        return parts.Unauthorized
            ? Results.Unauthorized()
            : Results.Ok(Compose.Shell(http.User.Identity?.Name, me, summary, reviewSummary, active, newTickets, parts.Missing));
    }

    private static async Task<IResult> GetHomeAsync(
        string? timezone,
        HttpContext http,
        CatalogApi catalog,
        LearnerApi learner,
        ProgressApi progress,
        ReviewApi review,
        TimeProvider time,
        CancellationToken ct)
    {
        var query = Query(timezone);
        var meTask = learner.GetAsync<LearnerMe>(http, "me", ct);
        var enrollmentsTask = learner.GetAsync<List<LearnerEnrollment>>(http, "me/enrollments", ct);
        var summaryTask = progress.GetAsync<ProgressSummary>(http, With("me/summary", query), ct);
        var weekTask = progress.GetAsync<ProgressXp>(http, With("me/xp?range=week", query), ct);
        var reviewTask = review.GetAsync<ReviewSummary>(http, With("summary", query), ct);
        var coursesTask = catalog.GetAsync<List<CatalogCourseInfo>>(http, "courses", ct);
        await Task.WhenAll(meTask, enrollmentsTask, summaryTask, weekTask, reviewTask, coursesTask);

        var parts = new Parts();
        var me = parts.Take(await meTask, "learner");
        var enrollments = parts.Take(await enrollmentsTask, "learner");
        var summary = parts.Take(await summaryTask, "progress");
        var week = parts.Take(await weekTask, "progress");
        var reviewSummary = parts.Take(await reviewTask, "review");
        var courses = parts.Take(await coursesTask, "catalog");

        // Round 2: the lines, and the word of the day in the active course's language.
        var language = enrollments?.FirstOrDefault() is { } first
            ? courses?.FirstOrDefault(c => c.Id == first.CourseId)?.TargetLanguage
            : courses?.FirstOrDefault()?.TargetLanguage;
        var linesTask = enrollments is null
            ? Task.FromResult<IReadOnlyList<EnrolledLine>?>(null)
            : Maybe(LinesAsync(http, catalog, learner, enrollments, courses, parts, withMaps: true, ct));
        var wordTask = language is null
            ? Task.FromResult<Downstream<CatalogWordOfTheDay>?>(null)
            : Maybe(catalog.GetAsync<CatalogWordOfTheDay>(http, $"word-of-the-day?language={Uri.EscapeDataString(language)}", ct));
        await Task.WhenAll(linesTask, wordTask);
        var lines = await linesTask;
        var word = await wordTask is { } w ? parts.Take(w, "catalog") : null;

        // Round 3: is that word already in the deck? 404 means no.
        bool? inDeck = null;
        if (word is not null)
        {
            var card = await review.GetAsync<ReviewCardRef>(http, $"cards/word/{Uri.EscapeDataString(word.Word.Id)}", ct);
            inDeck = card.Ok ? true : card.NotFound ? false : null;
            parts.Take(card, "review", notFoundIsEmpty: true);
        }

        if (parts.Unauthorized)
        {
            return Results.Unauthorized();
        }

        var localNow = Compose.LocalNow(time.GetUtcNow(), timezone);
        return Results.Ok(Compose.Home(
            localNow, http.User.Identity?.Name, me, lines, courses, summary, week, reviewSummary, word, inDeck, parts.Missing));
    }

    private static async Task<IResult> GetProgressAsync(
        string? range,
        string? timezone,
        HttpContext http,
        CatalogApi catalog,
        LearnerApi learner,
        ProgressApi progress,
        ReviewApi review,
        CancellationToken ct)
    {
        if (range is not (null or "week" or "month"))
        {
            return Results.Problem(statusCode: StatusCodes.Status400BadRequest, detail: "range is week or month.");
        }

        var query = Query(timezone);
        var enrollmentsTask = learner.GetAsync<List<LearnerEnrollment>>(http, "me/enrollments", ct);
        var coursesTask = catalog.GetAsync<List<CatalogCourseInfo>>(http, "courses", ct);
        var summaryTask = progress.GetAsync<ProgressSummary>(http, With("me/summary", query), ct);
        var xpTask = progress.GetAsync<ProgressXp>(http, With($"me/xp?range={range ?? "week"}", query), ct);
        var heatmapTask = progress.GetAsync<ProgressHeatmap>(http, With("me/heatmap", query), ct);
        var accuracyTask = progress.GetAsync<ProgressAccuracy>(http, With("me/accuracy", query), ct);
        var reviewTask = review.GetAsync<ReviewSummary>(http, With("summary", query), ct);
        await Task.WhenAll(enrollmentsTask, coursesTask, summaryTask, xpTask, heatmapTask, accuracyTask, reviewTask);

        var parts = new Parts();
        var enrollments = parts.Take(await enrollmentsTask, "learner");
        var courses = parts.Take(await coursesTask, "catalog");
        var summary = parts.Take(await summaryTask, "progress");
        var xp = parts.Take(await xpTask, "progress");
        var heatmap = parts.Take(await heatmapTask, "progress");
        var accuracy = parts.Take(await accuracyTask, "progress");
        var reviewSummary = parts.Take(await reviewTask, "review");

        // Round 2: states of every line, and the skills of the active one.
        var linesTask = enrollments is null
            ? Task.FromResult<IReadOnlyList<EnrolledLine>>([])
            : LinesAsync(http, catalog, learner, enrollments, courses, parts, withMaps: false, ct);
        var skillsTask = enrollments?.FirstOrDefault() is { } first
            ? Maybe(progress.GetAsync<ProgressSkills>(http, $"me/skills?courseId={Uri.EscapeDataString(first.CourseId)}", ct))
            : Task.FromResult<Downstream<ProgressSkills>?>(null);
        await Task.WhenAll(linesTask, skillsTask);
        var lines = enrollments is null ? null : await linesTask;
        var skills = await skillsTask is { } s ? parts.Take(s, "progress") : null;

        return parts.Unauthorized
            ? Results.Unauthorized()
            : Results.Ok(Compose.Progress(summary, xp, heatmap, accuracy, reviewSummary, lines, skills, parts.Missing));
    }

    private static async Task<IResult> GetProfileAsync(
        string? timezone,
        HttpContext http,
        CatalogApi catalog,
        LearnerApi learner,
        ProgressApi progress,
        AchievementsApi achievements,
        NotificationsApi notifications,
        IdentityApi identity,
        CancellationToken ct)
    {
        var query = Query(timezone);
        var meTask = learner.GetAsync<LearnerMe>(http, "me", ct);
        var enrollmentsTask = learner.GetAsync<List<LearnerEnrollment>>(http, "me/enrollments", ct);
        var settingsTask = learner.GetAsync<LearnerSettings>(http, "me/settings", ct);
        var coursesTask = catalog.GetAsync<List<CatalogCourseInfo>>(http, "courses", ct);
        var summaryTask = progress.GetAsync<ProgressSummary>(http, With("me/summary", query), ct);
        var ticketsTask = achievements.GetAsync<AchievementsTickets>(http, "me/tickets", ct);
        var identityTask = identity.GetAsync<IdentityMe>(http, "me", ct);
        var methodsTask = identity.GetAsync<IdentityMethods>(http, "methods", ct);
        var remindersTask = notifications.GetAsync<NotificationsReminders>(http, "me/reminders", ct);
        await Task.WhenAll(meTask, enrollmentsTask, settingsTask, coursesTask, summaryTask, ticketsTask, identityTask, methodsTask, remindersTask);

        var parts = new Parts();
        var me = parts.Take(await meTask, "learner");
        var enrollments = parts.Take(await enrollmentsTask, "learner");
        var settings = parts.Take(await settingsTask, "learner");
        var courses = parts.Take(await coursesTask, "catalog");
        var summary = parts.Take(await summaryTask, "progress");
        var tickets = parts.Take(await ticketsTask, "achievements");
        var identityMe = parts.Take(await identityTask, "identity");
        var methods = parts.Take(await methodsTask, "identity");
        var reminders = parts.Take(await remindersTask, "notifications");

        // Round 2: interchanges passed, from each line's states.
        IReadOnlyList<LearnerStates?>? states = null;
        if (enrollments is not null)
        {
            var lines = await LinesAsync(http, catalog, learner, enrollments, courses, parts, withMaps: false, ct);
            states = [.. lines.Select(l => l.States)];
        }

        return parts.Unauthorized
            ? Results.Unauthorized()
            : Results.Ok(Compose.Profile(
                http.User.Identity?.Name, me, identityMe, enrollments, courses, states, summary, tickets, settings, methods, reminders, parts.Missing));
    }
}
