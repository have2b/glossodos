using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Catalog.Data;

namespace Catalog.Seed;

/// <summary>A seed file turned into entities: the course graph (zones, stations, station words, exercises) and its words.</summary>
public sealed record CourseContent(Language Language, Course Course, IReadOnlyList<Word> Words);

public sealed class SeedException(string message) : Exception(message);

/// <summary>Builds and validates the entities of one seed file. Throws <see cref="SeedException"/> naming the bad item.</summary>
public static partial class CourseBuilder
{
    public const int LessonXp = 20;
    public const int ExamXp = 50;
    public const decimal ExamPassMark = 0.8m;

    private static readonly string[] Articles = ["der", "die", "das"];
    private static readonly string[] FormKinds = ["plural", "past", "builtFrom"];

    /// <summary>Instruction templates; <c>{0}</c> is the exercise's meaning (in the UI language) or its text.</summary>
    public static readonly IReadOnlyDictionary<string, Localized> Instructions = new Dictionary<string, Localized>
    {
        ["translate"] = new("How do you say \"{0}\"?", "Nói \"{0}\" thế nào?", "Wie sagt man „{0}“?"),
        ["meaning"] = new("What does \"{0}\" mean?", "\"{0}\" nghĩa là gì?", "Was bedeutet „{0}“?"),
        ["gap"] = new("Fill the gap", "Điền vào chỗ trống", "Ergänze die Lücke"),
        ["article"] = new("Pick the article", "Chọn mạo từ đúng", "Wähle den Artikel"),
        ["build"] = new("Build the sentence: \"{0}\"", "Ghép thành câu: \"{0}\"", "Bilde den Satz: „{0}“"),
        ["order"] = new("Put the words in order", "Sắp xếp các từ theo đúng thứ tự", "Bring die Wörter in die richtige Reihenfolge"),
        ["listen"] = new("What did you hear?", "Bạn đã nghe thấy gì?", "Was hast du gehört?"),
        ["speak"] = new("Say it out loud", "Hãy đọc to câu này", "Sprich den Satz laut"),
    };

    public static CourseContent Build(SeedFile file)
    {
        var target = file.Language.Code;
        var course = new Course
        {
            Id = file.Course.Id,
            TargetLanguage = target,
            CefrLevel = file.Course.CefrLevel,
            Tag = file.Course.Tag,
            Color = file.Course.Color,
            Title = file.Course.Title,
        };
        var words = new List<Word>();

        for (var z = 0; z < file.Zones.Count; z++)
        {
            var seedZone = file.Zones[z];
            var zone = new Zone { Id = $"{course.Id}-zone-{z + 1}", CourseId = course.Id, Ordinal = z + 1, Title = seedZone.Title };
            course.Zones.Add(zone);

            for (var s = 0; s < seedZone.Stations.Count; s++)
            {
                var seed = seedZone.Stations[s];
                var id = $"{course.Id}-{Slug(seed.Title)}";
                var where = $"{file.Course.Id} station \"{seed.Title}\"";
                if (seed.Kind is not (StationKind.Lesson or StationKind.Exam))
                {
                    throw new SeedException($"{where}: kind must be lesson or exam.");
                }

                RequireAll(seed.Subtitle, $"{where} subtitle");
                RequireAll(seed.Description, $"{where} description");
                var exam = seed.Kind == StationKind.Exam;
                var station = new Station
                {
                    Id = id,
                    ZoneId = zone.Id,
                    Ordinal = s + 1,
                    Kind = seed.Kind,
                    Title = seed.Title,
                    Subtitle = seed.Subtitle,
                    Description = seed.Description,
                    Minutes = seed.Minutes,
                    Xp = seed.Xp ?? (exam ? ExamXp : LessonXp),
                    PassMark = exam ? ExamPassMark : null,
                    Drill = seed.Drill,
                };
                zone.Stations.Add(station);

                var stationWords = seed.Words ?? [];
                if (exam && stationWords.Count > 0)
                {
                    throw new SeedException($"{where}: exams introduce no words.");
                }

                for (var w = 0; w < stationWords.Count; w++)
                {
                    var word = BuildWord(stationWords[w], target, where);
                    words.Add(word);
                    station.Words.Add(new StationWord { StationId = id, WordId = word.Id, Ordinal = w + 1 });
                }

                var exercises = seed.Exercises ?? [];
                for (var x = 0; x < exercises.Count; x++)
                {
                    station.Exercises.Add(BuildExercise(exercises[x], $"{id}-{x + 1}", id, x + 1, target, $"{where} exercise {x + 1}"));
                }
            }
        }

        var duplicate = words.GroupBy(w => w.Id).FirstOrDefault(g => g.Count() > 1);
        if (duplicate is not null)
        {
            throw new SeedException($"{file.Course.Id}: word {duplicate.Key} is introduced twice.");
        }

        return new CourseContent(new Language { Code = target, NativeName = file.Language.NativeName }, course, words);
    }

    private static Word BuildWord(SeedWord seed, string language, string where)
    {
        var id = seed.Id ?? $"{language}-{Slug(seed.Lemma)}";
        where = $"{where} word {seed.Lemma}";
        if (seed.Article is not null && !Articles.Contains(seed.Article))
        {
            throw new SeedException($"{where}: article must be der, die or das.");
        }

        RequireTranslations(seed.Tr, language, where);
        var word = new Word
        {
            Id = id,
            Language = language,
            Lemma = seed.Lemma,
            Article = seed.Article,
            PartOfSpeech = seed.Pos,
            Ipa = seed.Ipa,
            Forms = [.. (seed.Forms ?? []).Select(f => FormKinds.Contains(f.Key)
                ? new WordForm(f.Key, f.Value)
                : throw new SeedException($"{where}: unknown form {f.Key}."))],
        };
        word.Translations.AddRange(seed.Tr.Select(t => new WordTranslation { WordId = id, UiLanguage = t.Key, Text = t.Value }));
        if (seed.Ex is { } ex)
        {
            RequireTranslations(ex.Tr, language, $"{where} example", englishFallback: false);
            word.Examples.Add(new WordExample { WordId = id, Ordinal = 1, Text = ex.Text, Translations = ToLocalized(ex.Tr, ex.Text) });
        }

        return word;
    }

    private static Exercise BuildExercise(SeedExercise seed, string id, string stationId, int ordinal, string language, string where)
    {
        if (!ExerciseKind.All.Contains(seed.Kind))
        {
            throw new SeedException($"{where}: unknown kind {seed.Kind}.");
        }

        if (!Skill.All.Contains(seed.Skill))
        {
            throw new SeedException($"{where}: unknown skill {seed.Skill}.");
        }

        if (!Instructions.TryGetValue(seed.Prompt, out var template))
        {
            throw new SeedException($"{where}: unknown prompt template {seed.Prompt}.");
        }

        if (seed.Meaning is not null)
        {
            RequireTranslations(seed.Meaning, language, $"{where} meaning");
        }

        if (seed.Hint is not null)
        {
            // A speaking drill's hint is its translation: none for a learner whose UI is the course's language.
            RequireTranslations(seed.Hint, language, $"{where} hint", englishFallback: seed.Kind != ExerciseKind.Speak);
        }

        if (seed.Note is not null)
        {
            RequireAll(seed.Note, $"{where} note");
        }

        var instruction = seed.Prompt switch
        {
            "translate" or "build" => Fill(template, seed.Meaning ?? throw new SeedException($"{where}: {seed.Prompt} needs a meaning.")),
            "meaning" => Fill(template, new Dictionary<string, string> { ["en"] = seed.Text ?? throw new SeedException($"{where}: meaning needs a text.") }),
            _ => template,
        };

        var options = (seed.Options ?? []).Select((o, i) => o.ValueKind switch
        {
            JsonValueKind.String => new ExerciseOption(Text: o.GetString()),
            JsonValueKind.Object => new ExerciseOption(Meaning: ToLocalized(OptionMeaning(o, language, $"{where} option {i + 1}"), null)),
            _ => throw new SeedException($"{where}: options are strings or objects."),
        }).ToList();

        ExerciseAnswer answer;
        if (seed.Kind == ExerciseKind.Speak)
        {
            // The text is what to say: it is shown, and is the answer.
            if (string.IsNullOrWhiteSpace(seed.Text) || seed.Text.Contains("___", StringComparison.Ordinal))
            {
                throw new SeedException($"{where}: speak needs the sentence to say.");
            }

            if (options.Count > 0 || seed.Answer.ValueKind is not (JsonValueKind.Undefined or JsonValueKind.Null))
            {
                throw new SeedException($"{where}: speak has no options or answer; the text is the answer.");
            }

            if (seed.Text.Any(char.IsDigit))
            {
                throw new SeedException($"{where}: speak text spells numbers out (recognizers write digits).");
            }

            answer = new ExerciseAnswer();
        }
        else if (seed.Kind == ExerciseKind.Build)
        {
            var tokens = seed.Answer.ValueKind == JsonValueKind.Array
                ? seed.Answer.EnumerateArray().Select(t => t.GetString() ?? "").ToList()
                : throw new SeedException($"{where}: a build answer is the list of tokens in order.");
            var given = options.Select(o => o.Text ?? "").Order(StringComparer.Ordinal);
            if (!given.SequenceEqual(tokens.Order(StringComparer.Ordinal)))
            {
                throw new SeedException($"{where}: the answer must use exactly the given tokens.");
            }

            answer = new ExerciseAnswer(Tokens: tokens);
        }
        else
        {
            var index = seed.Answer.ValueKind == JsonValueKind.Number ? seed.Answer.GetInt32() : -1;
            if (index < 0 || index >= options.Count)
            {
                throw new SeedException($"{where}: the answer must be the index of an option.");
            }

            if (options.Count < 2)
            {
                throw new SeedException($"{where}: needs at least two options.");
            }

            if (seed.Kind == ExerciseKind.Article && !options.Select(o => o.Text).SequenceEqual(Articles))
            {
                throw new SeedException($"{where}: article options are der, die, das.");
            }

            if (seed.Kind is ExerciseKind.Gap or ExerciseKind.Article && seed.Text?.Contains("___", StringComparison.Ordinal) != true)
            {
                throw new SeedException($"{where}: the text needs a ___ gap.");
            }

            if (seed.Kind == ExerciseKind.Listen && string.IsNullOrEmpty(seed.Text))
            {
                throw new SeedException($"{where}: listen needs the text that is heard.");
            }

            answer = new ExerciseAnswer(Index: index);
        }

        return new Exercise
        {
            Id = id,
            StationId = stationId,
            Ordinal = ordinal,
            Kind = seed.Kind,
            Skill = seed.Skill,
            Prompt = new ExercisePrompt(instruction, seed.Text, seed.Hint is null ? null : ToLocalized(seed.Hint, null)),
            Options = options,
            Answer = answer,
            Note = seed.Note,
        };
    }

    private static Dictionary<string, string> OptionMeaning(JsonElement option, string language, string where)
    {
        var meaning = option.EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetString() ?? "");
        RequireTranslations(meaning, language, where);
        return meaning;
    }

    /// <summary>
    /// Text in the learner's language about something in the course's language: every UI language except the
    /// course's own needs a value. English is the fallback, so it's needed too (an English word's gloss),
    /// except for example sentences, which stand for themselves in their own language.
    /// </summary>
    private static void RequireTranslations(Dictionary<string, string> values, string language, string where, bool englishFallback = true)
    {
        foreach (var ui in Localized.Languages.Where(l => l != language || (englishFallback && l == "en")))
        {
            if (!values.TryGetValue(ui, out var text) || string.IsNullOrWhiteSpace(text))
            {
                throw new SeedException($"{where}: missing {ui}.");
            }
        }
    }

    private static void RequireAll(Localized text, string where)
    {
        if (string.IsNullOrWhiteSpace(text.En) || string.IsNullOrWhiteSpace(text.Vi) || string.IsNullOrWhiteSpace(text.De))
        {
            throw new SeedException($"{where}: needs en, vi and de.");
        }
    }

    private static Localized ToLocalized(Dictionary<string, string> values, string? fallbackEn) =>
        new(values.GetValueOrDefault("en") ?? fallbackEn ?? "", values.GetValueOrDefault("vi"), values.GetValueOrDefault("de"));

    private static Localized Fill(Localized template, Dictionary<string, string> argument)
    {
        string Arg(string language) => argument.GetValueOrDefault(language) ?? argument["en"];
        return new(
            string.Format(CultureInfo.InvariantCulture, template.En, Arg("en")),
            string.Format(CultureInfo.InvariantCulture, template.Vi!, Arg("vi")),
            string.Format(CultureInfo.InvariantCulture, template.De!, Arg("de")));
    }

    /// <summary>"Am Bahnhof" → "am-bahnhof", "Ich heiße…" → "ich-heisse" (same rule as the frontend fixtures).</summary>
    public static string Slug(string text)
    {
        var lower = text.ToLowerInvariant()
            .Replace("ä", "ae", StringComparison.Ordinal)
            .Replace("ö", "oe", StringComparison.Ordinal)
            .Replace("ü", "ue", StringComparison.Ordinal)
            .Replace("ß", "ss", StringComparison.Ordinal)
            .Normalize(NormalizationForm.FormD);
        return NonAlphanumeric().Replace(lower, "-").Trim('-');
    }

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NonAlphanumeric();
}
