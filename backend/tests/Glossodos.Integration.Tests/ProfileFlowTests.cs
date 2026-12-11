using System.Text.Json;

namespace Glossodos.Integration.Tests;

/// <summary>
/// The gateway's /api/profile over learner, catalog, progress, achievements and identity.
/// Category=Integration: needs Docker.
/// </summary>
[Trait("Category", "Integration")]
public sealed class ProfileFlowTests(AppFixture fixture)
{
    [Fact]
    public async Task ANewLearnersProfile()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);

        var profile = await (await browser.GetAsync("/api/profile?timezone=Asia/Ho_Chi_Minh")).JsonAsync();

        Assert.Equal("[]", profile.GetProperty("missing").GetRawText());
        Assert.Equal("Linh Tran", profile.GetProperty("name").GetString());
        Assert.EndsWith("@example.com", profile.GetProperty("email").GetString());
        Assert.Equal("vi", profile.GetProperty("nativeLanguage").GetString());
        Assert.False(string.IsNullOrEmpty(profile.GetProperty("pass").GetProperty("number").GetString()));
        Assert.Equal("de-a1", Assert.Single(profile.GetProperty("courses").EnumerateArray()).GetProperty("id").GetString());

        var stats = profile.GetProperty("stats");
        Assert.Equal(0, stats.GetProperty("streak").GetInt32());
        Assert.Equal(0, stats.GetProperty("interchanges").GetInt32());
        Assert.Equal(0, stats.GetProperty("totalXp").GetInt64());

        var tickets = profile.GetProperty("tickets");
        Assert.Equal(12, tickets.GetProperty("total").GetInt32());
        Assert.Equal(12, tickets.GetProperty("items").GetArrayLength());
        Assert.All(tickets.GetProperty("items").EnumerateArray(), t => Assert.Equal(JsonValueKind.Null, t.GetProperty("earnedAt").ValueKind));

        Assert.Equal(30, profile.GetProperty("settings").GetProperty("dailyGoalXp").GetInt32());
        var methods = profile.GetProperty("signInMethods");
        Assert.True(methods.GetProperty("password").GetBoolean());
        Assert.Empty(methods.GetProperty("passkeys").EnumerateArray());
    }
}
