using System.Text.Json;
using Catalog.Api;
using Catalog.Data;
using Catalog.Seed;

namespace Glossodos.Catalog.Tests;

public sealed class CourseBuilderTests
{
    private static readonly Localized Text = new("en", "vi", "de");

    private static SeedFile File(SeedExercise exercise, SeedWord? word = null) => new(
        new SeedLanguage("de", "Deutsch"),
        new SeedCourse("de-a1", "A1", "A1", "orange", "Deutsch"),
        [new SeedZone("Zone", [new SeedStation("Am Bahnhof", Text, Text, 6, Words: word is null ? [] : [word], Exercises: [exercise])])]);

    private static SeedExercise Choice(string answer, params string[] options) => new(
        ExerciseKind.Choice, "reading", "translate",
        [.. options.Select(o => JsonSerializer.SerializeToElement(o))],
        JsonSerializer.SerializeToElement(JsonSerializer.Deserialize<JsonElement>(answer)),
        Meaning: new() { ["en"] = "the ticket", ["vi"] = "vé" });

    [Fact]
    public void FillsInstructionTemplatesPerLanguage()
    {
        var exercise = CourseBuilder.Build(File(Choice("0", "die Fahrkarte", "der Zug"))).Course.Zones[0].Stations[0].Exercises[0];
        Assert.Equal("de-a1-am-bahnhof-1", exercise.Id);
        Assert.Equal("How do you say \"the ticket\"?", exercise.Prompt.Instruction.En);
        Assert.Equal("Nói \"vé\" thế nào?", exercise.Prompt.Instruction.Vi);
        // No German meaning for a German word: the English one stands in.
        Assert.Equal("Wie sagt man „the ticket“?", exercise.Prompt.Instruction.De);
    }

    [Theory]
    [InlineData("2")]
    [InlineData("-1")]
    [InlineData("\"die Fahrkarte\"")]
    public void RejectsAnAnswerThatIsNotAnOption(string answer) =>
        Assert.Throws<SeedException>(() => CourseBuilder.Build(File(Choice(answer, "die Fahrkarte", "der Zug"))));

    [Fact]
    public void RejectsABuildAnswerWithOtherTokens()
    {
        var build = new SeedExercise(
            ExerciseKind.Build, "writing", "order",
            [.. new[] { "fährt", "Wann" }.Select(t => JsonSerializer.SerializeToElement(t))],
            JsonSerializer.SerializeToElement(new[] { "Wann", "kommt" }));
        Assert.Throws<SeedException>(() => CourseBuilder.Build(File(build)));
    }

    private static SeedExercise Speak(string? text, IReadOnlyList<JsonElement>? options = null) => new(
        ExerciseKind.Speak, "speaking", "speak", options, default, Text: text,
        Hint: new() { ["en"] = "The train is on time.", ["vi"] = "Tàu đến đúng giờ." });

    [Fact]
    public void ASpeakingDrillShowsTheSentenceItGrades()
    {
        var exercise = CourseBuilder.Build(File(Speak("Der Zug ist pünktlich."))).Course.Zones[0].Stations[0].Exercises[0];
        Assert.Equal("Say it out loud", exercise.Prompt.Instruction.En);
        Assert.Equal("Der Zug ist pünktlich.", exercise.Prompt.Text);
        Assert.Equal("Tàu đến đúng giờ.", exercise.Prompt.Hint!.Vi);
        Assert.Empty(exercise.Options);
        Assert.Equal(new ExerciseAnswer(), exercise.Answer);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Der Zug ___ pünktlich.")]
    [InlineData("Gleis 4, bitte.")]
    public void RejectsASpeakingDrillWithoutASayableSentence(string? text) =>
        Assert.Throws<SeedException>(() => CourseBuilder.Build(File(Speak(text))));

    [Fact]
    public void RejectsASpeakingDrillWithOptions() =>
        Assert.Throws<SeedException>(() => CourseBuilder.Build(File(Speak("Hallo!", [JsonSerializer.SerializeToElement("Hallo")]))));

    [Fact]
    public void RejectsAWordWithoutAVietnameseTranslation()
    {
        var word = new SeedWord("Zug", "noun", new() { ["en"] = "the train" }, Article: "der");
        var error = Assert.Throws<SeedException>(() => CourseBuilder.Build(File(Choice("0", "a", "b"), word)));
        Assert.Contains("missing vi", error.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("Am Bahnhof", "am-bahnhof")]
    [InlineData("Ich heiße…", "ich-heisse")]
    [InlineData("Prüfung 1", "pruefung-1")]
    [InlineData("Hallo!", "hallo")]
    [InlineData("check in", "check-in")]
    public void SlugsMatchTheFrontend(string title, string slug) => Assert.Equal(slug, CourseBuilder.Slug(title));

    [Theory]
    [InlineData(null, "en")]
    [InlineData("", "en")]
    [InlineData("vi", "vi")]
    [InlineData("vi-VN,vi;q=0.9,en;q=0.8", "vi")]
    [InlineData("fr-FR, de;q=0.5", "de")]
    [InlineData("en;q=0.2, de;q=0.8", "de")]
    [InlineData("ja", "en")]
    public void PicksTheUiLanguage(string? header, string expected) => Assert.Equal(expected, UiLanguage.FromHeader(header));

    [Fact]
    public void LocalizedFallsBackToEnglish()
    {
        var text = new Localized("Greetings", Vi: "Chào hỏi");
        Assert.Equal("Chào hỏi", text.Pick("vi"));
        Assert.Equal("Greetings", text.Pick("de"));
        Assert.Equal("Greetings", text.Pick("en"));
    }
}
