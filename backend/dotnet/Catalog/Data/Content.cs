namespace Catalog.Data;

// The course content. Ids are readable slugs ("de-a1", "de-a1-zone-2", "de-a1-am-bahnhof", "de-bahnhof"):
// stable across re-seeding, and the frontend uses them in URLs (/lines/de-a1, /practice/de-a1-am-bahnhof).

public sealed class Language
{
    /// <summary>ISO 639-1 code: <c>de</c>, <c>en</c>, <c>vi</c>.</summary>
    public required string Code { get; set; }

    /// <summary>The language's own name ("Deutsch").</summary>
    public required string NativeName { get; set; }
}

public sealed class Course
{
    public required string Id { get; set; }

    /// <summary>The language being learned (<see cref="Language.Code"/>).</summary>
    public required string TargetLanguage { get; set; }

    public required string CefrLevel { get; set; }

    /// <summary>Short label on the line's badge, e.g. "A1".</summary>
    public required string Tag { get; set; }

    /// <summary>Line color: <c>orange</c> or <c>blue</c>.</summary>
    public required string Color { get; set; }

    /// <summary>Course name in its own language ("Deutsch", "English").</summary>
    public required string Title { get; set; }

    public List<Zone> Zones { get; set; } = [];
}

public sealed class Zone
{
    public required string Id { get; set; }
    public required string CourseId { get; set; }

    /// <summary>1-based position on the line.</summary>
    public int Ordinal { get; set; }

    /// <summary>In the target language ("Unterwegs").</summary>
    public required string Title { get; set; }

    public List<Station> Stations { get; set; } = [];
}

public static class StationKind
{
    public const string Lesson = "lesson";
    public const string Exam = "exam";
}

public sealed class Station
{
    public required string Id { get; set; }
    public required string ZoneId { get; set; }

    /// <summary>1-based position within the zone.</summary>
    public int Ordinal { get; set; }

    /// <summary><see cref="StationKind.Lesson"/> or <see cref="StationKind.Exam"/> (an interchange).</summary>
    public required string Kind { get; set; }

    /// <summary>In the target language ("Am Bahnhof").</summary>
    public required string Title { get; set; }

    public required Localized Subtitle { get; set; }
    public required Localized Description { get; set; }
    public int Minutes { get; set; }
    public int Xp { get; set; }

    /// <summary>Share of correct answers needed to pass an exam (0.8); null for lessons.</summary>
    public decimal? PassMark { get; set; }

    /// <summary>The drill a lesson ends with, e.g. <c>speaking</c>.</summary>
    public string? Drill { get; set; }

    public bool IsExam => Kind == StationKind.Exam;

    public List<StationWord> Words { get; set; } = [];
    public List<Exercise> Exercises { get; set; } = [];
}

public sealed record WordForm(string Kind, string Value);

public sealed class Word
{
    public required string Id { get; set; }

    /// <summary>The word's language (<see cref="Language.Code"/>).</summary>
    public required string Language { get; set; }

    public required string Lemma { get; set; }

    /// <summary><c>der</c>, <c>die</c> or <c>das</c> for German nouns.</summary>
    public string? Article { get; set; }

    public required string PartOfSpeech { get; set; }
    public string? Ipa { get; set; }
    public string? AudioUrl { get; set; }

    /// <summary>Plural, past forms or what it's built from (kinds <c>plural</c>, <c>past</c>, <c>builtFrom</c>).</summary>
    public List<WordForm> Forms { get; set; } = [];

    public List<WordTranslation> Translations { get; set; } = [];
    public List<WordExample> Examples { get; set; } = [];
}

public sealed class WordTranslation
{
    public required string WordId { get; set; }
    public required string UiLanguage { get; set; }
    public required string Text { get; set; }
}

public sealed class WordExample
{
    public int Id { get; set; }
    public required string WordId { get; set; }
    public int Ordinal { get; set; }

    /// <summary>In the word's language.</summary>
    public required string Text { get; set; }

    public required Localized Translations { get; set; }
}

public sealed class StationWord
{
    public required string StationId { get; set; }
    public required string WordId { get; set; }
    public int Ordinal { get; set; }
    public Word? Word { get; set; }
}

public static class ExerciseKind
{
    public const string Choice = "choice";
    public const string Gap = "gap";
    public const string Article = "article";
    public const string Build = "build";
    public const string Listen = "listen";

    /// <summary>Say <see cref="ExercisePrompt.Text"/> out loud; practice grades the speech recognizer's transcript.</summary>
    public const string Speak = "speak";

    public static readonly IReadOnlyList<string> All = [Choice, Gap, Article, Build, Listen, Speak];
}

public static class Skill
{
    public static readonly IReadOnlyList<string> All = ["reading", "listening", "writing", "speaking"];
}

/// <summary>
/// What the learner sees: the instruction in their language, optionally a text in the target language
/// (the sentence with a gap, the sentence that is heard) and a hint.
/// </summary>
public sealed record ExercisePrompt(Localized Instruction, string? Text = null, Localized? Hint = null);

/// <summary>An option is either target-language text or a meaning in the learner's language (listening).</summary>
public sealed record ExerciseOption(string? Text = null, Localized? Meaning = null);

/// <summary>The index of the right option, or for <c>build</c> the tokens in the right order.</summary>
public sealed record ExerciseAnswer(int? Index = null, IReadOnlyList<string>? Tokens = null);

public sealed class Exercise
{
    public required string Id { get; set; }
    public required string StationId { get; set; }
    public int Ordinal { get; set; }

    /// <summary>One of <see cref="ExerciseKind.All"/>.</summary>
    public required string Kind { get; set; }

    /// <summary>One of <see cref="Skill.All"/>.</summary>
    public required string Skill { get; set; }

    public required ExercisePrompt Prompt { get; set; }
    public List<ExerciseOption> Options { get; set; } = [];
    public required ExerciseAnswer Answer { get; set; }

    /// <summary>Shown after answering (grammar or usage note).</summary>
    public Localized? Note { get; set; }
}

/// <summary>An explicit word of the day; days without a row rotate through the language's words.</summary>
public sealed class WordOfDay
{
    public DateOnly Date { get; set; }
    public required string Language { get; set; }
    public required string WordId { get; set; }
}
