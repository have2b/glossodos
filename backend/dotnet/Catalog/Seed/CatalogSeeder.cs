using System.Text.Json;
using Catalog.Data;
using Microsoft.EntityFrameworkCore;

namespace Catalog.Seed;

/// <summary>
/// Loads the courses in Seed/*.json (embedded) into the database. Runs on startup in development, and where
/// <c>Catalog:SeedOnStartup</c> is true. Each course is replaced as a whole in one transaction, so running it
/// again is harmless and edits to the files take effect on the next start.
/// </summary>
public sealed partial class CatalogSeeder(CatalogDb db, ILogger<CatalogSeeder> log)
{
    private const string ResourcePrefix = "Catalog.Seed.";

    // Arbitrary key for pg_advisory_xact_lock: instances starting together seed one after the other.
    private const long LockKey = 0x676c6f7373;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    /// <summary>Every embedded seed file, parsed (not yet validated).</summary>
    public static IReadOnlyList<SeedFile> LoadFiles()
    {
        var assembly = typeof(CatalogSeeder).Assembly;
        return [.. assembly.GetManifestResourceNames()
            .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal) && n.EndsWith(".json", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal)
            .Select(n =>
            {
                using var stream = assembly.GetManifestResourceStream(n)!;
                return JsonSerializer.Deserialize<SeedFile>(stream, Json) ?? throw new SeedException($"{n} is empty.");
            })];
    }

    public async Task SeedAsync(CancellationToken ct)
    {
        var contents = LoadFiles().Select(CourseBuilder.Build).ToList();

        var strategy = db.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({LockKey})", ct);

            foreach (var content in contents)
            {
                var language = await db.Languages.FindAsync([content.Language.Code], ct);
                if (language is null)
                {
                    db.Languages.Add(content.Language);
                }
                else
                {
                    language.NativeName = content.Language.NativeName;
                }

                // Zones, stations, station words and exercises go with the course (cascade); translations and
                // examples with the words.
                await db.Courses.Where(c => c.Id == content.Course.Id).ExecuteDeleteAsync(ct);
                var wordIds = content.Words.Select(w => w.Id).ToList();
                await db.Words.Where(w => wordIds.Contains(w.Id)).ExecuteDeleteAsync(ct);

                db.Courses.Add(content.Course);
                db.Words.AddRange(content.Words);
                await db.SaveChangesAsync(ct);
                LogSeeded(content.Course.Id, content.Course.Zones.Sum(z => z.Stations.Count), content.Words.Count);
            }

            await tx.CommitAsync(ct);
        });
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Seeded course {CourseId}: {Stations} stations, {Words} words")]
    private partial void LogSeeded(string courseId, int stations, int words);
}
