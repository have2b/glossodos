using System.Globalization;
using Glossodos.Messaging;
using Learner.Data;
using Microsoft.EntityFrameworkCore;

namespace Learner.Events.Identity;

/// <summary>Creates the learner and gives them the next pass number of their sign-up year.</summary>
public sealed class UserRegisteredHandler(LearnerDbContext db) : IEventHandler<UserRegistered>
{
    public async Task HandleAsync(UserRegistered data, EventEnvelope envelope, CancellationToken ct)
    {
        if (await db.Learners.AnyAsync(l => l.UserId == data.UserId, ct))
        {
            return;
        }

        var year = data.CreatedAt.UtcDateTime.Year;
        db.Learners.Add(new LearnerProfile
        {
            UserId = data.UserId,
            PassNumber = PassNumber.Format(await NextNumberAsync(year, ct), year),
            DisplayName = data.DisplayName,
            NativeLanguage = data.NativeLanguage,
            UiLanguage = data.UiLanguage,
            CreatedAt = data.CreatedAt,
        });
    }

    /// <summary>Atomic per-year counter (row lock until the dispatcher's transaction commits).</summary>
    private async Task<int> NextNumberAsync(int year, CancellationToken ct) =>
        (await db.Database.SqlQuery<int>($"""
            INSERT INTO pass_number_counters (year, last) VALUES ({year}, 1)
            ON CONFLICT (year) DO UPDATE SET last = pass_number_counters.last + 1
            RETURNING last AS "Value"
            """).ToListAsync(ct)).Single();
}

/// <summary>Removes everything learner keeps about the user: profile, settings, enrollments and station progress.</summary>
public sealed class AccountDeletedHandler(LearnerDbContext db) : IEventHandler<AccountDeleted>
{
    public async Task HandleAsync(AccountDeleted data, EventEnvelope envelope, CancellationToken ct)
    {
        await db.StationProgress.Where(p => p.UserId == data.UserId).ExecuteDeleteAsync(ct);
        await db.Settings.Where(s => s.UserId == data.UserId).ExecuteDeleteAsync(ct);
        await db.Enrollments.Where(e => e.UserId == data.UserId).ExecuteDeleteAsync(ct);
        await db.Learners.Where(l => l.UserId == data.UserId).ExecuteDeleteAsync(ct);
    }
}

public static class PassNumber
{
    /// <summary><c>0412-2026</c>: at least four digits, then the year.</summary>
    public static string Format(int number, int year) =>
        string.Create(CultureInfo.InvariantCulture, $"{number:D4}-{year}");
}
