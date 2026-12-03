namespace Catalog.Data;

/// <summary>
/// Text the learner reads in their own language (subtitles, descriptions, translations, notes), one value
/// per UI language. Stored as jsonb. Text in the course's target language is never localized.
/// </summary>
public sealed record Localized(string En, string? Vi = null, string? De = null)
{
    /// <summary>The UI languages the app ships in; <c>en</c> is the fallback.</summary>
    public static readonly IReadOnlyList<string> Languages = ["en", "vi", "de"];

    /// <summary>The text for <paramref name="language"/> (<c>en</c>, <c>vi</c> or <c>de</c>), falling back to English.</summary>
    public string Pick(string language) => language switch
    {
        "vi" when !string.IsNullOrEmpty(Vi) => Vi,
        "de" when !string.IsNullOrEmpty(De) => De,
        _ => En,
    };
}
