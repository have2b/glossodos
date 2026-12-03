using Catalog.Data;
using Catalog.Seed;

namespace Glossodos.Catalog.Tests;

/// <summary>The authored course content: it loads, ids are stable, and it matches the design's line maps.</summary>
public sealed class SeedContentTests
{
    private static readonly IReadOnlyList<CourseContent> Courses = [.. CatalogSeeder.LoadFiles().Select(CourseBuilder.Build)];

    private static CourseContent Course(string id) => Courses.Single(c => c.Course.Id == id);

    private static IEnumerable<Station> Stations(CourseContent c) => c.Course.Zones.SelectMany(z => z.Stations);

    // Minutes and new words per lesson, as on the sample's route maps (sample/glossodos-pages.html).
    public static TheoryData<string, string, int, int> Lessons => new()
    {
        { "de-a1", "Hallo!", 5, 8 },
        { "de-a1", "Ich heiße…", 6, 10 },
        { "de-a1", "Zahlen", 7, 14 },
        { "de-a1", "Im Café", 6, 11 },
        { "de-a1", "Am Bahnhof", 6, 12 },
        { "de-a1", "Einkaufen", 7, 13 },
        { "de-a1", "Meine Wohnung", 7, 15 },
        { "de-a1", "Der Alltag", 8, 12 },
        { "en-b1", "Small talk", 6, 10 },
        { "en-b1", "Emails that work", 8, 12 },
        { "en-b1", "Phrasal verbs at work", 7, 14 },
        { "en-b1", "Meetings", 8, 12 },
        { "en-b1", "At the airport", 6, 13 },
        { "en-b1", "Giving directions", 7, 11 },
    };

    [Fact]
    public void BothCoursesLoad()
    {
        Assert.Equal(["de-a1", "en-b1"], Courses.Select(c => c.Course.Id).Order());
        Assert.Equal([4, 4, 3], Course("de-a1").Course.Zones.Select(z => z.Stations.Count));
        Assert.Equal([5, 3], Course("en-b1").Course.Zones.Select(z => z.Stations.Count));
        Assert.Equal(["Erste Schritte", "Unterwegs", "Zu Hause"], Course("de-a1").Course.Zones.Select(z => z.Title));
        Assert.Equal(["At work", "Travel"], Course("en-b1").Course.Zones.Select(z => z.Title));
    }

    [Fact]
    public void IdsMatchTheOnesTheFrontendUses()
    {
        var ids = Courses.SelectMany(Stations).Select(s => s.Id).ToHashSet();
        Assert.Contains("de-a1-hallo", ids);
        Assert.Contains("de-a1-ich-heisse", ids);
        Assert.Contains("de-a1-am-bahnhof", ids);
        Assert.Contains("de-a1-pruefung-1", ids);
        Assert.Contains("en-b1-phrasal-verbs-at-work", ids);
        Assert.Equal("de-a1-zone-2", Course("de-a1").Course.Zones[1].Id);
        Assert.Contains(Course("de-a1").Words, w => w.Id == "de-bahnhof");
    }

    [Fact]
    public void IdsAreUniqueAcrossCourses()
    {
        AssertUnique(Courses.SelectMany(c => c.Words).Select(w => w.Id));
        AssertUnique(Courses.SelectMany(Stations).Select(s => s.Id));
        AssertUnique(Courses.SelectMany(Stations).SelectMany(s => s.Exercises).Select(x => x.Id));

        static void AssertUnique(IEnumerable<string> ids)
        {
            var duplicates = ids.GroupBy(i => i).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
            Assert.Empty(duplicates);
        }
    }

    [Theory]
    [MemberData(nameof(Lessons))]
    public void LessonsMatchTheSample(string courseId, string title, int minutes, int newWords)
    {
        var station = Stations(Course(courseId)).Single(s => s.Title == title);
        Assert.Equal(StationKind.Lesson, station.Kind);
        Assert.Equal(minutes, station.Minutes);
        Assert.Equal(newWords, station.Words.Count);
        Assert.InRange(station.Exercises.Count, 6, 10);
        Assert.Equal(CourseBuilder.LessonXp, station.Xp);
    }

    [Fact]
    public void ExamsCloseEveryZoneWithAFullPool()
    {
        foreach (var zone in Courses.SelectMany(c => c.Course.Zones))
        {
            var exam = zone.Stations[^1];
            Assert.True(exam.IsExam, $"{zone.Id} ends with an exam");
            Assert.Single(zone.Stations, s => s.IsExam);
            Assert.Equal(0.8m, exam.PassMark);
            Assert.Empty(exam.Words);
            Assert.True(zone.Stations.Sum(s => s.Exercises.Count) >= 20, $"{zone.Id} has at least 20 exam questions");
        }
    }

    [Fact]
    public void AmBahnhofKeepsTheSampleContent()
    {
        var station = Stations(Course("de-a1")).Single(s => s.Id == "de-a1-am-bahnhof");
        var words = Course("de-a1").Words.ToDictionary(w => w.Id);
        Assert.Equal(
            ["die Fahrkarte", "das Gleis", "der Zug", "umsteigen", "abfahren", "die Verspätung"],
            station.Words.Take(6).Select(sw => words[sw.WordId]).Select(w => w.Article is null ? w.Lemma : $"{w.Article} {w.Lemma}"));
        Assert.Equal("speaking", station.Drill);

        var first = station.Exercises[0];
        Assert.Equal("How do you say \"the ticket\"?", first.Prompt.Instruction.En);
        Assert.Equal("die Fahrkarte", first.Options[first.Answer.Index!.Value].Text);
        var build = station.Exercises.Single(x => x.Kind == ExerciseKind.Build);
        Assert.Equal(["Wann", "fährt", "der", "Zug", "ab", "?"], build.Answer.Tokens);
    }

    [Fact]
    public void GermanWordsHaveArticlesOnNounsAndTranslations()
    {
        foreach (var word in Courses.SelectMany(c => c.Words))
        {
            if (word.Language == "de")
            {
                Assert.Equal(word.PartOfSpeech == "noun", word.Article is not null);
            }
            else
            {
                Assert.Null(word.Article);
            }

            Assert.Contains(word.Translations, t => t.UiLanguage == "en");
            Assert.Contains(word.Translations, t => t.UiLanguage == "vi");
            Assert.Single(word.Examples);
        }
    }
}
