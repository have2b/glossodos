using Catalog.Audio;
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
        api.MapPost("/words/batch", GetWordBatchAsync);
    }

    /// <summary>At most this many ids per batch (a review queue is far smaller).</summary>
    public const int MaxWordsPerBatch = 500;

    /// <summary>
    /// Words with their zone number on the course line, for review cards. Unknown ids are left out;
    /// the order follows the request.
    /// </summary>
    private static async Task<IResult> GetWordBatchAsync(
        WordBatchRequest body, HttpRequest request, CatalogDb db, AudioClips audio, CancellationToken ct)
    {
        var wanted = (body.Ids ?? []).Distinct(StringComparer.Ordinal).ToList();
        if (wanted.Count > MaxWordsPerBatch)
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status400BadRequest,
                detail: $"At most {MaxWordsPerBatch} ids per batch.");
        }

        var words = await ContentEndpoints.WordQuery(db).Where(w => wanted.Contains(w.Id)).ToListAsync(ct);
        // The zone where a word is first introduced (lowest zone, then station).
        var zones = await (
            from sw in db.StationWords
            join st in db.Stations on sw.StationId equals st.Id
            join z in db.Zones on st.ZoneId equals z.Id
            where wanted.Contains(sw.WordId)
            select new { sw.WordId, Zone = z.Ordinal, Station = st.Ordinal })
            .AsNoTracking()
            .ToListAsync(ct);
        var zoneOf = zones
            .GroupBy(r => r.WordId)
            .ToDictionary(g => g.Key, g => g.OrderBy(r => r.Zone).ThenBy(r => r.Station).First().Zone);

        var language = UiLanguage.From(request);
        var byId = words.ToDictionary(w => w.Id);
        return TypedResults.Ok(wanted.Where(byId.ContainsKey)
            .Select(i => new InternalWord(WordResponse.From(byId[i], language, audio), zoneOf.GetValueOrDefault(i)))
            .ToList());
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

    private static async Task<IResult> GetStationExercisesAsync(
        string id, HttpRequest request, CatalogDb db, AudioClips audio, CancellationToken ct)
    {
        var spoken = await (
            from s in db.Stations
            join z in db.Zones on s.ZoneId equals z.Id
            join c in db.Courses on z.CourseId equals c.Id
            where s.Id == id
            select c.TargetLanguage).FirstOrDefaultAsync(ct);
        if (spoken is null)
        {
            return TypedResults.NotFound();
        }

        var exercises = await db.Exercises.AsNoTracking()
            .Where(x => x.StationId == id).OrderBy(x => x.Ordinal).ToListAsync(ct);
        var language = UiLanguage.From(request);
        return TypedResults.Ok(exercises.Select(x => InternalExercise.From(x, language, audio, spoken)).ToList());
    }

    private static async Task<IResult> GetZoneExercisesAsync(
        string id, HttpRequest request, CatalogDb db, AudioClips audio, CancellationToken ct)
    {
        var spoken = await (
            from z in db.Zones
            join c in db.Courses on z.CourseId equals c.Id
            where z.Id == id
            select c.TargetLanguage).FirstOrDefaultAsync(ct);
        if (spoken is null)
        {
            return TypedResults.NotFound();
        }

        var exercises = await Outlines.ZonePool(db, id).AsNoTracking().ToListAsync(ct);
        var language = UiLanguage.From(request);
        return TypedResults.Ok(exercises.Select(x => InternalExercise.From(x, language, audio, spoken)).ToList());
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

public sealed record WordBatchRequest(IReadOnlyList<string>? Ids);

/// <summary>A word for another service; <paramref name="Zone"/> is 1-based, 0 when no station introduces it.</summary>
public sealed record InternalWord(WordResponse Word, int Zone);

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
    string? Note,
    string? AudioUrl = null)
{
    /// <summary>
    /// <paramref name="language"/> is the UI language; <paramref name="spoken"/> the course's, for the
    /// clip of a <c>listen</c> sentence (or the model of a <c>speak</c> one).
    /// </summary>
    public static InternalExercise From(Exercise x, string language, AudioClips audio, string spoken) => new(
        x.Id,
        x.StationId,
        x.Kind,
        x.Skill,
        x.Prompt.Instruction.Pick(language),
        x.Prompt.Text,
        x.Prompt.Hint?.Pick(language) is { Length: > 0 } hint ? hint : null,
        [.. x.Options.Select(o => o.Text ?? o.Meaning?.Pick(language) ?? "")],
        x.Answer,
        x.Note?.Pick(language),
        x.Kind is ExerciseKind.Listen or ExerciseKind.Speak ? audio.Url(spoken, x.Prompt.Text) : null);
}
