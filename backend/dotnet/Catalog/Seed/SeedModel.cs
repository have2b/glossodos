using System.Text.Json;
using Catalog.Data;

namespace Catalog.Seed;

// The shape of Seed/*.json: one file per course. Ids are derived (course id + slug of the title), so the
// files only hold content. Exercise instructions come from templates (see Instructions).

public sealed record SeedFile(SeedLanguage Language, SeedCourse Course, IReadOnlyList<SeedZone> Zones);

public sealed record SeedLanguage(string Code, string NativeName);

public sealed record SeedCourse(string Id, string CefrLevel, string Tag, string Color, string Title);

public sealed record SeedZone(string Title, IReadOnlyList<SeedStation> Stations);

public sealed record SeedStation(
    string Title,
    Localized Subtitle,
    Localized Description,
    int Minutes,
    string Kind = StationKind.Lesson,
    int? Xp = null,
    string? Drill = null,
    IReadOnlyList<SeedWord>? Words = null,
    IReadOnlyList<SeedExercise>? Exercises = null);

/// <summary>
/// A word, introduced by the station that lists it. <see cref="Tr"/> holds the translations per UI language
/// (for words of the course's own language, the <c>en</c> entry of an English word is a short gloss).
/// </summary>
public sealed record SeedWord(
    string Lemma,
    string Pos,
    Dictionary<string, string> Tr,
    string? Article = null,
    string? Ipa = null,
    Dictionary<string, string>? Forms = null,
    SeedExample? Ex = null,
    string? Id = null);

public sealed record SeedExample(string Text, Dictionary<string, string> Tr);

/// <summary>
/// An exercise. <see cref="Prompt"/> names an instruction template; <see cref="Meaning"/> fills templates
/// that quote a meaning ("How do you say …?"). <see cref="Options"/> are strings (target language) or
/// objects with a text per UI language. <see cref="Answer"/> is an option index, or for <c>build</c> the
/// tokens in order.
/// </summary>
public sealed record SeedExercise(
    string Kind,
    string Skill,
    string Prompt,
    IReadOnlyList<JsonElement>? Options,
    JsonElement Answer,
    string? Text = null,
    Dictionary<string, string>? Meaning = null,
    Dictionary<string, string>? Hint = null,
    Localized? Note = null);
