using Catalog.Audio;
using Catalog.Data;
using Microsoft.EntityFrameworkCore;

namespace Catalog.Api;

/// <summary>
/// What the app shows: courses, line maps, station details and words. Reachable through the gateway
/// (<c>/api/catalog/**</c>); text for the learner comes in the language of <c>Accept-Language</c>.
/// Nothing here reveals exercise answers.
/// </summary>
public static class ContentEndpoints
{
    public static void MapContentEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("").RequireAuthorization().WithTags("Content");
        api.MapGet("/courses", ListCoursesAsync).WithName("ListCourses");
        api.MapGet("/courses/{id}/map", GetMapAsync).WithName("GetCourseMap");
        api.MapGet("/stations/{id}", GetStationAsync).WithName("GetStation");
        api.MapGet("/words", GetWordsAsync).WithName("GetWords");
        api.MapGet("/word-of-the-day", GetWordOfTheDayAsync).WithName("GetWordOfTheDay");
    }

    public const int MaxWordsPerRequest = 100;

    private static async Task<IResult> ListCoursesAsync(CatalogDb db, CancellationToken ct)
    {
        var courses = await db.Courses.AsNoTracking()
            .OrderBy(c => c.TargetLanguage).ThenBy(c => c.CefrLevel)
            .Select(c => new
            {
                Course = c,
                Zones = c.Zones.Count,
                Stations = c.Zones.SelectMany(z => z.Stations).Count(),
            })
            .ToListAsync(ct);
        return TypedResults.Ok(courses.Select(c => CourseResponse.From(c.Course, c.Zones, c.Stations)).ToList());
    }

    private static async Task<IResult> GetMapAsync(string id, HttpRequest request, CatalogDb db, CancellationToken ct)
    {
        var course = await db.Courses.AsNoTracking()
            .Include(c => c.Zones.OrderBy(z => z.Ordinal))
            .ThenInclude(z => z.Stations.OrderBy(s => s.Ordinal))
            .AsSplitQuery()
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null)
        {
            return TypedResults.NotFound();
        }

        var language = UiLanguage.From(request);
        var stationIds = course.Zones.SelectMany(z => z.Stations).Select(s => s.Id).ToList();
        var wordCounts = await db.StationWords
            .Where(sw => stationIds.Contains(sw.StationId))
            .GroupBy(sw => sw.StationId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Count, ct);

        var number = 0;
        var zones = course.Zones.Select(z => new MapZone(
            z.Id,
            z.Ordinal,
            z.Title,
            [.. z.Stations.Select(s => new MapStation(
                s.Id,
                ++number,
                s.Title,
                s.Subtitle.Pick(language),
                s.Minutes,
                s.IsExam ? 0 : wordCounts.GetValueOrDefault(s.Id),
                s.IsExam))])).ToList();

        return TypedResults.Ok(new MapResponse(CourseResponse.From(course, course.Zones.Count, number), zones));
    }

    private static async Task<IResult> GetStationAsync(string id, HttpRequest request, CatalogDb db, CancellationToken ct)
    {
        var station = await db.Stations.AsNoTracking()
            .Include(s => s.Words.OrderBy(w => w.Ordinal)).ThenInclude(w => w.Word)
            .FirstOrDefaultAsync(s => s.Id == id, ct);
        if (station is null)
        {
            return TypedResults.NotFound();
        }

        var zone = await db.Zones.AsNoTracking().SingleAsync(z => z.Id == station.ZoneId, ct);
        var outline = await Outlines.ForCourseAsync(db, zone.CourseId, ct) ?? [];
        var language = UiLanguage.From(request);

        return TypedResults.Ok(new StationResponse(
            station.Id,
            zone.CourseId,
            new StationZone(zone.Id, zone.Ordinal, zone.Title),
            outline.FirstOrDefault(o => o.Id == station.Id)?.Number ?? 0,
            station.Title,
            station.Subtitle.Pick(language),
            station.IsExam,
            station.Minutes,
            station.IsExam ? 0 : station.Words.Count,
            await Outlines.QuestionsAsync(db, station, ct),
            station.Xp,
            station.PassMark,
            station.Description.Pick(language),
            station.Drill,
            [.. station.Words.Select(w => new StationWordResponse(w.WordId, w.Word!.Article, w.Word.Lemma))]));
    }

    private static async Task<IResult> GetWordsAsync(string? ids, HttpRequest request, CatalogDb db, AudioClips audio, CancellationToken ct)
    {
        var wanted = (ids ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.Ordinal)
            .ToList();
        if (wanted.Count > MaxWordsPerRequest)
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status400BadRequest,
                detail: $"At most {MaxWordsPerRequest} ids per request.");
        }

        var words = await WordQuery(db).Where(w => wanted.Contains(w.Id)).ToListAsync(ct);
        var language = UiLanguage.From(request);
        var byId = words.ToDictionary(w => w.Id);
        // In the order asked for; unknown ids are left out.
        return TypedResults.Ok(wanted.Where(byId.ContainsKey).Select(i => WordResponse.From(byId[i], language, audio)).ToList());
    }

    private static async Task<IResult> GetWordOfTheDayAsync(
        string? language, HttpRequest request, CatalogDb db, TimeProvider time, AudioClips audio, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(language))
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status400BadRequest, detail: "language is required.");
        }

        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        var wordId = await db.WordsOfDay.Where(w => w.Date == today && w.Language == language)
            .Select(w => w.WordId).FirstOrDefaultAsync(ct);
        if (wordId is null)
        {
            // No pick for today: rotate through the language's words, one per day.
            var count = await db.Words.CountAsync(w => w.Language == language, ct);
            if (count == 0)
            {
                return TypedResults.NotFound();
            }

            wordId = await db.Words.Where(w => w.Language == language).OrderBy(w => w.Id)
                .Skip(today.DayNumber % count).Select(w => w.Id).FirstAsync(ct);
        }

        var word = await WordQuery(db).SingleAsync(w => w.Id == wordId, ct);
        return TypedResults.Ok(new WordOfTheDayResponse(today, WordResponse.From(word, UiLanguage.From(request), audio)));
    }

    internal static IQueryable<Word> WordQuery(CatalogDb db) =>
        db.Words.AsNoTracking()
            .Include(w => w.Translations)
            .Include(w => w.Examples.OrderBy(x => x.Ordinal))
            .AsSplitQuery();
}

public sealed record CourseResponse(
    string Id, string Name, string Level, string? NextLevel, string Tag, string Color, string TargetLanguage, int Zones, int Stations)
{
    private static readonly string[] Levels = ["A1", "A2", "B1", "B2", "C1", "C2"];

    public static CourseResponse From(Course c, int zones, int stations)
    {
        var index = Array.IndexOf(Levels, c.CefrLevel);
        var next = index >= 0 && index < Levels.Length - 1 ? Levels[index + 1] : null;
        return new(c.Id, c.Title, c.CefrLevel, next, c.Tag, c.Color, c.TargetLanguage, zones, stations);
    }
}

public sealed record MapResponse(CourseResponse Course, IReadOnlyList<MapZone> Zones);

public sealed record MapZone(string Id, int Number, string Title, IReadOnlyList<MapStation> Stations);

/// <summary><paramref name="Name"/> is in the target language, <paramref name="Subtitle"/> in the UI language.</summary>
public sealed record MapStation(string Id, int Number, string Name, string Subtitle, int Minutes, int NewWords, bool Exam);

public sealed record StationZone(string Id, int Number, string Title);

public sealed record StationWordResponse(string Id, string? Article, string Lemma);

public sealed record StationResponse(
    string Id,
    string CourseId,
    StationZone Zone,
    int Number,
    string Name,
    string Subtitle,
    bool Exam,
    int Minutes,
    int NewWords,
    int Questions,
    int Xp,
    decimal? PassMark,
    string Description,
    string? Drill,
    IReadOnlyList<StationWordResponse> Words);

public sealed record WordExampleResponse(string Text, string? Translation, string? AudioUrl = null);

public sealed record WordResponse(
    string Id,
    string Language,
    string Lemma,
    string? Article,
    string PartOfSpeech,
    string? Ipa,
    string? AudioUrl,
    IReadOnlyList<WordForm> Forms,
    string? Translation,
    WordExampleResponse? Example)
{
    public static WordResponse From(Word w, string language, AudioClips audio)
    {
        var translation = w.Translations.FirstOrDefault(t => t.UiLanguage == language)
            ?? w.Translations.FirstOrDefault(t => t.UiLanguage == "en");
        var example = w.Examples.FirstOrDefault();
        // An example in the learner's own language (English for an English speaker) has no translation.
        var exampleTranslation = example?.Translations.Pick(language) is { } t && t != example.Text ? t : null;
        return new(
            w.Id, w.Language, w.Lemma, w.Article, w.PartOfSpeech, w.Ipa, audio.Url(w.Language, AudioClips.Spoken(w)), w.Forms,
            translation?.Text,
            example is null ? null : new WordExampleResponse(example.Text, exampleTranslation, audio.Url(w.Language, example.Text)));
    }
}

public sealed record WordOfTheDayResponse(DateOnly Date, WordResponse Word);
