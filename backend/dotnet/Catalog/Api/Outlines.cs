using Catalog.Data;
using Microsoft.EntityFrameworkCore;

namespace Catalog.Api;

/// <summary>A station's place on its line: number counts every station from the start (1-based).</summary>
public sealed record OutlineStop(string Id, string ZoneId, int ZoneNumber, string Kind, int Number);

public static class Outlines
{
    /// <summary>Exams draw this many questions from their zone's pool.</summary>
    public const int ExamQuestions = 20;

    /// <summary>Every station of a course in line order, or null if there is no such course.</summary>
    public static async Task<IReadOnlyList<OutlineStop>?> ForCourseAsync(CatalogDb db, string courseId, CancellationToken ct)
    {
        if (!await db.Courses.AnyAsync(c => c.Id == courseId, ct))
        {
            return null;
        }

        var rows = await (
            from z in db.Zones
            join s in db.Stations on z.Id equals s.ZoneId
            where z.CourseId == courseId
            orderby z.Ordinal, s.Ordinal
            select new { s.Id, ZoneId = z.Id, ZoneNumber = z.Ordinal, s.Kind })
            .AsNoTracking()
            .ToListAsync(ct);

        return [.. rows.Select((r, i) => new OutlineStop(r.Id, r.ZoneId, r.ZoneNumber, r.Kind, i + 1))];
    }

    /// <summary>How many questions a station asks: its exercises, or for an exam a draw from the zone's pool.</summary>
    public static async Task<int> QuestionsAsync(CatalogDb db, Station station, CancellationToken ct) =>
        station.IsExam
            ? Math.Min(ExamQuestions, await ZonePool(db, station.ZoneId).CountAsync(ct))
            : await db.Exercises.CountAsync(x => x.StationId == station.Id, ct);

    /// <summary>An exam's question pool: every exercise of every station in the zone (lessons and the exam itself).</summary>
    public static IQueryable<Exercise> ZonePool(CatalogDb db, string zoneId) =>
        from x in db.Exercises
        join s in db.Stations on x.StationId equals s.Id
        where s.ZoneId == zoneId
        orderby s.Ordinal, x.Ordinal
        select x;
}
