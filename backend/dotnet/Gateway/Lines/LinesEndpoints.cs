using Gateway.Aggregates;

namespace Gateway.Lines;

// What catalog (GET /courses/{id}/map) and learner (GET /me/courses/{id}/stations) answer.

public sealed record CatalogCourse(string Id, string Name, string Level, string? NextLevel, string Tag, string Color, string TargetLanguage);

public sealed record CatalogStation(string Id, int Number, string Name, string Subtitle, int Minutes, int NewWords, bool Exam);

public sealed record CatalogZone(string Id, int Number, string Title, IReadOnlyList<CatalogStation> Stations);

public sealed record CatalogMap(CatalogCourse Course, IReadOnlyList<CatalogZone> Zones);

public sealed record LearnerStationState(string Id, string State);

public sealed record LearnerSummary(int StationsDone, int Stations, int InterchangesPassed, int Interchanges, int StopsToNextLevel);

public sealed record LearnerStates(string CourseId, string Status, string? CurrentStationId, IReadOnlyList<LearnerStationState> Stations, LearnerSummary Summary);

// GET /api/lines/{courseId}: the route map the Lines page draws.

/// <summary><see cref="Seconds"/> is the time on the line; null when progress couldn't be reached.</summary>
public sealed record LineSummary(
    int StationsDone, int Stations, int InterchangesPassed, int Interchanges, int StopsToNextLevel, string? NextLevel, long? Seconds);

/// <summary><see cref="State"/> is <c>done</c>, <c>now</c> or <c>locked</c>; null when learner couldn't be reached.</summary>
public sealed record LineStation(string Id, int Number, string Name, string Subtitle, int Minutes, int NewWords, bool Exam, string? State);

public sealed record LineZone(string Id, int Number, string Title, IReadOnlyList<LineStation> Stations);

/// <summary>
/// The line: catalog's map with learner's states. <see cref="Missing"/> names the services that couldn't be
/// reached (<c>catalog</c>: no course and no zones; <c>learner</c>: no summary and no states;
/// <c>progress</c>: no time on the line).
/// </summary>
public sealed record LineView(
    string CourseId, CatalogCourse? Course, LineSummary? Summary, IReadOnlyList<LineZone> Zones, IReadOnlyList<string> Missing)
{
    public static LineView Merge(string courseId, CatalogMap? map, LearnerStates? states, long? seconds = null, bool progressMissing = false)
    {
        var stateById = states?.Stations.ToDictionary(s => s.Id, s => s.State) ?? [];
        var zones = map?.Zones.Select(z => new LineZone(
            z.Id,
            z.Number,
            z.Title,
            [.. z.Stations.Select(s => new LineStation(
                s.Id, s.Number, s.Name, s.Subtitle, s.Minutes, s.NewWords, s.Exam, stateById.GetValueOrDefault(s.Id)))])).ToList() ?? [];
        var summary = states?.Summary is { } sum
            ? new LineSummary(sum.StationsDone, sum.Stations, sum.InterchangesPassed, sum.Interchanges, sum.StopsToNextLevel, map?.Course.NextLevel, seconds)
            : null;
        string[] missing =
        [
            .. map is null ? ["catalog"] : Array.Empty<string>(),
            .. states is null ? ["learner"] : Array.Empty<string>(),
            .. progressMissing ? ["progress"] : Array.Empty<string>(),
        ];
        return new LineView(courseId, map?.Course, summary, zones, missing);
    }
}

public static class LinesEndpoints
{
    public static IEndpointRouteBuilder MapLinesEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/lines/{courseId}", GetLineAsync).RequireAuthorization().WithTags("Lines").WithName("GetLine");
        return app;
    }

    /// <summary>
    /// Catalog's map, learner's states and progress's time on the line, fetched in parallel. If one of them fails the answer still comes,
    /// with <see cref="LineView.Missing"/> saying what is left out; only both failing is an error.
    /// </summary>
    private static async Task<IResult> GetLineAsync(
        string courseId, HttpContext http, CatalogApi catalog, LearnerApi learner, ProgressApi progress, CancellationToken ct)
    {
        var id = Uri.EscapeDataString(courseId);
        var mapTask = catalog.GetAsync<CatalogMap>(http, $"courses/{id}/map", ct);
        var statesTask = learner.GetAsync<LearnerStates>(http, $"me/courses/{id}/stations", ct);
        var timeTask = progress.GetAsync<ProgressCourseTime>(http, $"me/courses/{id}/time", ct);
        await Task.WhenAll(mapTask, statesTask, timeTask);
        var (map, states, time) = (await mapTask, await statesTask, await timeTask);

        if (map.Unauthorized || states.Unauthorized || time.Unauthorized)
        {
            return Results.Unauthorized();
        }

        if (states.NotFound)
        {
            return Problem(StatusCodes.Status404NotFound, "not-enrolled", $"Not enrolled in {courseId}.");
        }

        if (map.NotFound)
        {
            return Problem(StatusCodes.Status404NotFound, "unknown-course", $"There is no course {courseId}.");
        }

        if (!map.Ok && !states.Ok)
        {
            return Problem(StatusCodes.Status503ServiceUnavailable, "lines-unavailable", "Neither the catalog nor your progress could be loaded.");
        }

        return Results.Ok(LineView.Merge(courseId, map.Value, states.Value, time.Value?.Seconds, progressMissing: !time.Ok));
    }

    private static IResult Problem(int status, string code, string detail) =>
        Results.Problem(statusCode: status, detail: detail, extensions: new Dictionary<string, object?> { ["code"] = code });
}
