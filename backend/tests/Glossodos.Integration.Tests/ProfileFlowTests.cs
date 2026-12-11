using System.Net;
using System.Text.Json;
using Npgsql;

namespace Glossodos.Integration.Tests;

/// <summary>
/// The gateway's /api/profile over learner, catalog, progress, achievements and identity; settings reaching
/// other services; tickets awarded once; and account deletion reaching every database.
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

    [Fact]
    public async Task TheNewCardLimitReachesReview()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);
        var patched = await browser.SendAsync(HttpMethod.Patch, "/api/learner/me/settings", new { newCardsPerDay = 5 });
        Assert.Equal(HttpStatusCode.OK, patched.StatusCode);
        Assert.Equal(5, (await patched.JsonAsync()).GetProperty("newCardsPerDay").GetInt32());

        // The lesson brings 8 new words; learner.settings-changed lets review introduce only 5 a day.
        await Lessons.TakeAsync(fixture, browser, "de-a1-hallo", right: _ => true);
        await Lessons.EventuallyAsync(async () =>
        {
            var home = await (await browser.GetAsync("/api/home")).JsonAsync();
            return home.GetProperty("review").GetProperty("new").GetInt32() == 5 ? home : null;
        }, "a queue of 5 new cards");

        var profile = await (await browser.GetAsync("/api/profile")).JsonAsync();
        Assert.Equal(5, profile.GetProperty("settings").GetProperty("newCardsPerDay").GetInt32());
    }

    [Fact]
    public async Task ATicketIsAwardedOnce()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);
        await Lessons.TakeAsync(fixture, browser, "de-a1-hallo", right: _ => true);
        await TicketsEarnedAsync(browser, 2);
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsync("/api/achievements/me/tickets/seen", new { })).StatusCode);

        var firstXp = await TotalXpAsync(browser);

        // Another perfect lesson meets first-station's and perfect-run's rules again: nothing new. Achievements
        // has no signal of its own for "nothing happened", so wait for progress to count the lesson, then a bit.
        await Lessons.TakeAsync(fixture, browser, "de-a1-ich-heisse", right: _ => true);
        await Lessons.EventuallyAsync(async () =>
        {
            var profile = await (await browser.GetAsync("/api/profile")).JsonAsync();
            return profile.GetProperty("stats").GetProperty("totalXp").GetInt64() > firstXp ? profile : null;
        }, "the second lesson's XP");
        await Task.Delay(TimeSpan.FromSeconds(2), TestContext.Current.CancellationToken);

        var tickets = await (await browser.GetAsync("/api/achievements/me/tickets")).JsonAsync();
        Assert.Equal(2, tickets.GetProperty("earned").GetInt32());
        Assert.Equal(0, (await (await browser.GetAsync("/api/achievements/me/tickets/new")).JsonAsync()).GetArrayLength());
    }

    [Fact]
    public async Task DeletingTheAccountLeavesNoRowsInAnyService()
    {
        using var browser = await Lessons.EnrolledAsync(fixture);
        var userId = (await (await browser.GetAsync("/api/learner/me")).JsonAsync()).GetProperty("userId").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await browser.SendAsync(HttpMethod.Patch, "/api/learner/me/settings", new { dailyGoalXp = 50 })).StatusCode);
        await Lessons.TakeAsync(fixture, browser, "de-a1-hallo", right: _ => true);
        await TicketsEarnedAsync(browser, 2);
        await Lessons.EventuallyAsync(async () =>
        {
            var home = await (await browser.GetAsync("/api/home")).JsonAsync();
            return home.GetProperty("goal").GetProperty("xp").GetInt32() > 0 && home.GetProperty("review").GetProperty("due").GetInt32() > 0
                ? home
                : null;
        }, "the lesson in progress and review");

        // Every service holds something about the user before...
        foreach (var db in Databases)
        {
            Assert.NotEmpty(await RowsAsync(db, userId));
        }

        Assert.Equal(HttpStatusCode.NoContent, (await browser.SendAsync(HttpMethod.Delete, "/api/auth/account")).StatusCode);

        // ...and nothing once identity.account-deleted has reached them all.
        for (var i = 0; ; i++)
        {
            var left = new List<string>();
            foreach (var db in Databases)
            {
                left.AddRange((await RowsAsync(db, userId)).Select(r => $"{db}.{r.Key}: {r.Value}"));
            }

            if (left.Count == 0)
            {
                break;
            }

            Assert.True(i < 60, $"Rows left after 30 s: {string.Join(", ", left)}");
            await Task.Delay(500, TestContext.Current.CancellationToken);
        }
    }

    private static readonly string[] Databases = ["identitydb", "learnerdb", "progressdb", "practicedb", "reviewdb", "achievementsdb", "notificationsdb"];

    /// <summary>
    /// Rows about the user in every table of a database: columns user_id / UserId / Subject (OpenIddict's
    /// tokens) and AspNetUsers.Id. The outbox and inbox are left out: they hold events, not user data.
    /// </summary>
    private async Task<Dictionary<string, long>> RowsAsync(string database, Guid userId)
    {
        var ct = TestContext.Current.CancellationToken;
        var connectionString = await fixture.App.GetConnectionStringAsync(database, ct);
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(ct);

        var columns = new List<(string Table, string Column)>();
        await using (var find = new NpgsqlCommand(
            """
            SELECT table_name, column_name FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name NOT IN ('outbox_messages', 'inbox_messages')
              AND (column_name IN ('user_id', 'UserId', 'Subject') OR (table_name = 'AspNetUsers' AND column_name = 'Id'))
            """,
            connection))
        await using (var reader = await find.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                columns.Add((reader.GetString(0), reader.GetString(1)));
            }
        }

        var rows = new Dictionary<string, long>();
        foreach (var (table, column) in columns)
        {
            await using var count = new NpgsqlCommand($"SELECT count(*) FROM \"{table}\" WHERE \"{column}\"::text = @id", connection);
            count.Parameters.AddWithValue("id", userId.ToString());
            if ((long)(await count.ExecuteScalarAsync(ct))! is > 0 and var n)
            {
                rows[table] = n;
            }
        }

        return rows;
    }

    private static async Task TicketsEarnedAsync(Browser browser, int earned) =>
        await Lessons.EventuallyAsync(async () =>
        {
            var tickets = await (await browser.GetAsync("/api/achievements/me/tickets")).JsonAsync();
            return tickets.GetProperty("earned").GetInt32() >= earned ? tickets : null;
        }, $"{earned} tickets");

    private static async Task<long> TotalXpAsync(Browser browser)
    {
        var profile = await Lessons.EventuallyAsync(async () =>
        {
            var profile = await (await browser.GetAsync("/api/profile")).JsonAsync();
            return profile.GetProperty("stats").GetProperty("totalXp").GetInt64() > 0 ? profile : null;
        }, "the first lesson's XP");
        return profile.GetProperty("stats").GetProperty("totalXp").GetInt64();
    }
}
