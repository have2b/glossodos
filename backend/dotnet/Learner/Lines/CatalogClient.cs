using System.Net;
using Microsoft.Extensions.Caching.Memory;

namespace Learner.Lines;

/// <summary>Station facts learner needs from catalog's internal endpoints.</summary>
public sealed record CatalogStation(string Id, string CourseId, string ZoneId, string Kind, int Number);

/// <summary>
/// Reads line outlines and station facts from catalog (<c>/internal/**</c>, shared secret). Outlines change only
/// when content is re-seeded, so they are cached for a few minutes.
/// </summary>
public sealed class CatalogClient(HttpClient http, IMemoryCache cache)
{
    public static readonly TimeSpan CacheFor = TimeSpan.FromMinutes(10);

    /// <summary>The course's stations in line order, or null if catalog doesn't know the course.</summary>
    public async Task<CourseOutline?> OutlineAsync(string courseId, CancellationToken ct)
    {
        var key = $"outline:{courseId}";
        if (cache.TryGetValue(key, out CourseOutline? cached))
        {
            return cached;
        }

        var outline = await GetAsync<CourseOutline>($"internal/courses/{Uri.EscapeDataString(courseId)}/outline", ct);
        if (outline is not null)
        {
            cache.Set(key, outline, CacheFor);
        }

        return outline;
    }

    /// <summary>The station's course and kind, or null if there is no such station.</summary>
    public Task<CatalogStation?> StationAsync(string stationId, CancellationToken ct) =>
        GetAsync<CatalogStation>($"internal/stations/{Uri.EscapeDataString(stationId)}", ct);

    private async Task<T?> GetAsync<T>(string path, CancellationToken ct) where T : class
    {
        using var response = await http.GetAsync(path, ct);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }

        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<T>(ct);
    }
}
