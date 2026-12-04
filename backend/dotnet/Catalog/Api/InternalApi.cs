using Catalog.Data;
using Microsoft.EntityFrameworkCore;

namespace Catalog.Api;

/// <summary>
/// Service-to-service endpoints (shared secret, never routed by the gateway): line outlines for learner,
/// and exercises with their answers for practice.
/// </summary>
public static class InternalApi
{
    public static void MapInternalApi(this IEndpointRouteBuilder app)
    {
        var api = app.MapInternalGroup();
        api.MapGet("/courses/{id}/outline", GetOutlineAsync);
        api.MapGet("/stations/{id}", GetStationAsync);
        api.MapGet("/stations/{id}/exercises", GetStationExercisesAsync);
        api.MapGet("/zones/{id}/exercises", GetZoneExercisesAsync);
    }

    private static async Task<IResult> GetOutlineAsync(string id, CatalogDb db, CancellationToken ct) =>
        await Outlines.ForCourseAsync(db, id, ct) is { } outline
            ? TypedResults.Ok(new OutlineResponse(id, outline))
            : TypedResults.NotFound();

    private static async Task<IResult> GetStationAsync(string id, CatalogDb db, CancellationToken ct)
    {
        var row = await (
            from st in db.Stations
            join z in db.Zones on st.ZoneId equals z.Id
            where st.Id == id
            select new { Station = st, z.CourseId })
            .AsNoTracking()
            .FirstOrDefaultAsync(ct);
        if (row is null)
        {
            return TypedResults.NotFound();
        }

        var s = row.Station;
        var outline = await Outlines.ForCourseAsync(db, row.CourseId, ct) ?? [];
        var wordIds = await db.StationWords.AsNoTracking()
            .Where(w => w.StationId == s.Id).OrderBy(w => w.Ordinal).Select(w => w.WordId).ToListAsync(ct);
        return TypedResults.Ok(new InternalStation(
            s.Id,
            row.CourseId,
            s.ZoneId,
            s.Kind,
            s.Title,
            outline.FirstOrDefault(o => o.Id == s.Id)?.Number ?? 0,
            s.Minutes,
            s.Xp,
            s.PassMark,
            await Outlines.QuestionsAsync(db, s, ct),
            wordIds));
    }

    private static async Task<IResult> GetStationExercisesAsync(string id, HttpRequest request, CatalogDb db, CancellationToken ct)
    {
        if (!await db.Stations.AnyAsync(s => s.Id == id, ct))
        {
            return TypedResults.NotFound();
        }

        var exercises = await db.Exercises.AsNoTracking()
            .Where(x => x.StationId == id).OrderBy(x => x.Ordinal).ToListAsync(ct);
        var language = UiLanguage.From(request);
        return TypedResults.Ok(exercises.Select(x => InternalExercise.From(x, language)).ToList());
    }

    private static async Task<IResult> GetZoneExercisesAsync(string id, HttpRequest request, CatalogDb db, CancellationToken ct)
    {
        if (!await db.Zones.AnyAsync(z => z.Id == id, ct))
        {
            return TypedResults.NotFound();
        }

        var exercises = await Outlines.ZonePool(db, id).AsNoTracking().ToListAsync(ct);
        var language = UiLanguage.From(request);
        return TypedResults.Ok(exercises.Select(x => InternalExercise.From(x, language)).ToList());
    }
}

public sealed record OutlineResponse(string CourseId, IReadOnlyList<OutlineStop> Stations);

/// <summary>
/// A station for other services. <paramref name="Title"/> is in the target language ("Am Bahnhof");
/// <paramref name="WordIds"/> are the words it introduces, in order (practice reports them as new words).
/// </summary>
public sealed record InternalStation(
    string Id,
    string CourseId,
    string ZoneId,
    string Kind,
    string Title,
    int Number,
    int Minutes,
    int Xp,
    decimal? PassMark,
    int Questions,
    IReadOnlyList<string> WordIds);

/// <summary>An exercise with its answer, text resolved for the UI language.</summary>
public sealed record InternalExercise(
    string Id,
    string StationId,
    string Kind,
    string Skill,
    string Instruction,
    string? Text,
    string? Hint,
    IReadOnlyList<string> Options,
    ExerciseAnswer Answer,
    string? Note)
{
    public static InternalExercise From(Exercise x, string language) => new(
        x.Id,
        x.StationId,
        x.Kind,
        x.Skill,
        x.Prompt.Instruction.Pick(language),
        x.Prompt.Text,
        x.Prompt.Hint?.Pick(language),
        [.. x.Options.Select(o => o.Text ?? o.Meaning?.Pick(language) ?? "")],
        x.Answer,
        x.Note?.Pick(language));
}
