using Catalog.Audio;
using Catalog.Data;
using Catalog.Seed;

namespace Glossodos.Catalog.Tests;

/// <summary>The generated audio (tools/audio/generate.py) covers the content, and URLs are built from it.</summary>
public sealed class AudioTests
{
    private static readonly IReadOnlyList<CourseContent> Courses = [.. CatalogSeeder.LoadFiles().Select(CourseBuilder.Build)];
    private static readonly AudioClips Clips = new("https://audio.example/", AudioClips.LoadManifests());

    [Fact]
    public void EveryCourseHasAManifest()
    {
        Assert.Equal(
            Courses.Select(c => c.Course.TargetLanguage).Order(),
            AudioClips.LoadManifests().Select(m => m.Language).Order());
    }

    // A failure here means content changed without new audio: run `mise run audio`.
    [Fact]
    public void EveryWordExampleAndListeningSentenceHasAClip()
    {
        var missing = new List<string>();
        foreach (var course in Courses)
        {
            var language = course.Course.TargetLanguage;
            foreach (var word in course.Words)
            {
                Expect(language, AudioClips.Spoken(word));
                foreach (var example in word.Examples)
                {
                    Expect(language, example.Text);
                }
            }

            foreach (var exercise in course.Course.Zones.SelectMany(z => z.Stations).SelectMany(s => s.Exercises))
            {
                if (exercise.Kind is ExerciseKind.Listen or ExerciseKind.Speak)
                {
                    Expect(language, exercise.Prompt.Text!);
                }
            }
        }

        Assert.Empty(missing);

        void Expect(string language, string text)
        {
            if (!Clips.Has(language, text))
            {
                missing.Add($"{language}: {text}");
            }
        }
    }

    [Fact]
    public void AClipUrlIsAnOpaqueNameUnderTheBaseUrl()
    {
        var url = Clips.Url("de", "Hallo, wie geht's?");

        Assert.NotNull(url);
        Assert.Matches("^https://audio.example/[0-9a-f]{24}\\.mp3$", url);
        Assert.Equal("der Bahnhof", AudioClips.Spoken(new Word { Id = "x", Language = "de", Lemma = "Bahnhof", Article = "der", PartOfSpeech = "noun" }));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void NoBaseUrlMeansNoAudio(string? baseUrl)
    {
        Assert.Null(new AudioClips(baseUrl, AudioClips.LoadManifests()).Url("de", "Hallo, wie geht's?"));
    }

    [Fact]
    public void UnknownTextHasNoClip()
    {
        Assert.Null(Clips.Url("de", "Das steht nirgends."));
        Assert.Null(Clips.Url("en", "Hallo, wie geht's?"));
    }
}
