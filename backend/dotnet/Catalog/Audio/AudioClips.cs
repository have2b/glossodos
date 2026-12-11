using System.Text.Json;
using Catalog.Data;
using Microsoft.Extensions.Options;

namespace Catalog.Audio;

/// <summary>The <c>Audio</c> section: where the generated clips are served from.</summary>
public sealed class AudioOptions
{
    /// <summary>The bucket's public URL (R2, or MinIO locally). Without it no response carries audio.</summary>
    public string? BaseUrl { get; set; }
}

/// <summary>One <c>Seed/audio/&lt;course&gt;.json</c>, written by <c>tools/audio/generate.py</c>.</summary>
public sealed record AudioManifest(string Language, string Voice, IReadOnlyDictionary<string, string> Clips);

/// <summary>
/// Audio URLs for words, examples and listening sentences, from the generated manifests. A clip's name
/// is a salted hash, so a URL says nothing about what is spoken.
/// </summary>
public sealed class AudioClips
{
    // Logical names set in Catalog.csproj, apart from the course files the seeder loads.
    private const string ResourcePrefix = "Catalog.Audio.";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly string? baseUrl;
    private readonly Dictionary<(string Language, string Text), string> clips = [];

    public AudioClips(IOptions<AudioOptions> options)
        : this(options.Value.BaseUrl, LoadManifests())
    {
    }

    public AudioClips(string? baseUrl, IEnumerable<AudioManifest> manifests)
    {
        this.baseUrl = string.IsNullOrWhiteSpace(baseUrl) ? null : baseUrl.TrimEnd('/') + "/";
        foreach (var manifest in manifests)
        {
            foreach (var (text, file) in manifest.Clips)
            {
                clips[(manifest.Language, text)] = file;
            }
        }
    }

    /// <summary>What is said for a word: a noun with its article ("der Bahnhof").</summary>
    public static string Spoken(Word word) => word.Article is null ? word.Lemma : $"{word.Article} {word.Lemma}";

    /// <summary>The clip of <paramref name="text"/> in <paramref name="language"/>, or null without one.</summary>
    public string? Url(string language, string? text) =>
        baseUrl is not null && text is not null && clips.TryGetValue((language, text.Trim()), out var file) ? baseUrl + file : null;

    /// <summary>Whether a clip of <paramref name="text"/> exists, whatever the base URL.</summary>
    public bool Has(string language, string text) => clips.ContainsKey((language, text.Trim()));

    public static IReadOnlyList<AudioManifest> LoadManifests()
    {
        var assembly = typeof(AudioClips).Assembly;
        return [.. assembly.GetManifestResourceNames()
            .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal))
            .Order(StringComparer.Ordinal)
            .Select(n =>
            {
                using var stream = assembly.GetManifestResourceStream(n)!;
                return JsonSerializer.Deserialize<AudioManifest>(stream, Json) ?? throw new InvalidOperationException($"{n} is empty.");
            })];
    }
}
