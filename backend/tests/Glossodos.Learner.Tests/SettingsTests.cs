using System.Text.Json;
using Glossodos.Messaging;
using Learner.Data;
using Learner.Settings;

namespace Glossodos.Learner.Tests;

public sealed class SettingsTests
{
    private static readonly Guid User = Guid.NewGuid();

    private static LearnerProfile Learner() => new()
    {
        UserId = User,
        PassNumber = "0001-2026",
        DisplayName = "Linh Tran",
        NativeLanguage = "vi",
        UiLanguage = "vi",
    };

    [Fact]
    public void DefaultsMatchTheSample()
    {
        var response = SettingsResponse.From(LearnerSettings.Defaults(User), "vi");

        Assert.Equal(new SettingsResponse(30, false, "19:00", "UTC", 10, "vi", true, true, true), response);
    }

    [Theory]
    [InlineData(10, null, null, null, null)]
    [InlineData(80, 20, "07:30", "Asia/Ho_Chi_Minh", "de")]
    [InlineData(null, 5, "23:59", "Europe/Berlin", "en")]
    public void AllowedValuesPass(int? goal, int? cards, string? time, string? zone, string? language) =>
        Assert.Empty(SettingsRules.Validate(new SettingsPatch(goal, null, time, zone, cards, language)));

    [Fact]
    public void OtherValuesAreRefusedPerField()
    {
        var errors = SettingsRules.Validate(new SettingsPatch(
            DailyGoalXp: 40, ReminderTime: "7pm", Timezone: "Mars/Olympus", NewCardsPerDay: 15, UiLanguage: "fr"));

        Assert.Equal(["dailyGoalXp", "newCardsPerDay", "reminderTime", "timezone", "uiLanguage"], errors.Keys.Order());
    }

    [Fact]
    public void AppliesOnlyWhatChangesAndSaysSo()
    {
        var settings = LearnerSettings.Defaults(User);
        var learner = Learner();

        var changed = SettingsRules.Apply(settings, learner, new SettingsPatch(
            DailyGoalXp: 50, ReminderTime: "07:15", NewCardsPerDay: 10, UiLanguage: "de", ShowIpa: false));

        Assert.Equal(new SettingsChanged(User, DailyGoalXp: 50, ReminderTime: "07:15", UiLanguage: "de", ShowIpa: false), changed);
        Assert.Equal(50, settings.DailyGoalXp);
        Assert.Equal(new TimeOnly(7, 15), settings.ReminderTime);
        Assert.False(settings.ShowIpa);
        Assert.Equal("de", learner.UiLanguage);
    }

    [Fact]
    public void RepeatingAPatchChangesNothing()
    {
        var settings = LearnerSettings.Defaults(User);
        var learner = Learner();
        var patch = new SettingsPatch(DailyGoalXp: 30, Timezone: "UTC", UiLanguage: "vi", SoundEffects: true);

        Assert.Null(SettingsRules.Apply(settings, learner, patch));
        Assert.Null(SettingsRules.Apply(settings, learner, new SettingsPatch()));
    }

    [Fact]
    public void TheEventMatchesItsSchema()
    {
        var path = Path.Combine(AppContext.BaseDirectory, "../../../../../contracts/events/learner/settings-changed.v1.json");
        using var schema = JsonDocument.Parse(File.ReadAllText(path));
        var properties = schema.RootElement.GetProperty("properties").EnumerateObject().Select(p => p.Name).ToHashSet();
        var required = schema.RootElement.GetProperty("required").EnumerateArray().Select(r => r.GetString()).ToList();

        var json = JsonSerializer.SerializeToElement(
            new SettingsChanged(User, DailyGoalXp: 50, ReminderTime: "07:15", Timezone: "Asia/Ho_Chi_Minh"),
            EventEnvelope.JsonOptions);
        var names = json.EnumerateObject().Select(p => p.Name).ToList();

        Assert.Subset(properties, names.ToHashSet());
        Assert.All(required, r => Assert.Contains(r, names));
        Assert.Equal("learner.settings-changed", SettingsChanged.EventType);
        Assert.Equal("07:15", json.GetProperty("reminderTime").GetString());
    }
}
