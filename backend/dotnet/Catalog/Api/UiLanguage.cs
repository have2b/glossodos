using Catalog.Data;
using Microsoft.Net.Http.Headers;

namespace Catalog.Api;

public static class UiLanguage
{
    /// <summary>The UI language to answer in (see <see cref="FromHeader"/>).</summary>
    public static string From(HttpRequest request) => FromHeader(request.Headers.AcceptLanguage.ToString());

    /// <summary>
    /// The first of <c>en</c>, <c>vi</c>, <c>de</c> in an <c>Accept-Language</c> value (by quality, regions
    /// ignored), else English. The Angular app sends the language it was built for.
    /// </summary>
    public static string FromHeader(string? acceptLanguage)
    {
        if (string.IsNullOrWhiteSpace(acceptLanguage)
            || !StringWithQualityHeaderValue.TryParseList([acceptLanguage], out var values))
        {
            return "en";
        }

        var ranked = values
            .Where(v => v.Quality is not 0)
            .OrderByDescending(v => v.Quality ?? 1);
        foreach (var value in ranked)
        {
            var primary = (value.Value.Value ?? "").Split('-')[0].ToLowerInvariant();
            if (Localized.Languages.Contains(primary))
            {
                return primary;
            }
        }

        return "en";
    }
}
