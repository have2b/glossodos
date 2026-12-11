using System.Security.Claims;
using Glossodos.Messaging;
using Learner.Data;
using Microsoft.EntityFrameworkCore;

namespace Learner.Settings;

/// <summary><c>PATCH /me/profile</c>: null leaves a field as it is.</summary>
public sealed record ProfilePatch(string? DisplayName = null, string? NativeLanguage = null);

public sealed record ProfileResponse(Guid UserId, string PassNumber, string DisplayName, string NativeLanguage, string UiLanguage, DateTimeOffset Since)
{
    public static ProfileResponse From(LearnerProfile l) =>
        new(l.UserId, l.PassNumber, l.DisplayName, l.NativeLanguage, l.UiLanguage, l.CreatedAt);
}

/// <summary>The learner's settings and profile, as the Profile page changes them.</summary>
public static class SettingsEndpoints
{
    public const int MaxNameLength = 100;

    public static void MapSettingsEndpoints(this IEndpointRouteBuilder app)
    {
        var me = app.MapGroup("/me").RequireAuthorization().WithTags("Settings");
        me.MapGet("/settings", GetSettingsAsync).WithName("GetSettings");
        me.MapPatch("/settings", PatchSettingsAsync).WithName("UpdateSettings");
        me.MapGet("/profile", GetProfileAsync).WithName("GetProfile");
        me.MapPatch("/profile", PatchProfileAsync).WithName("UpdateProfile");
    }

    private static async Task<IResult> GetSettingsAsync(ClaimsPrincipal user, LearnerDbContext db, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        if (await db.Learners.AsNoTracking().FirstOrDefaultAsync(l => l.UserId == userId, ct) is not { } learner)
        {
            return NotALearner();
        }

        var settings = await db.Settings.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == userId, ct)
            ?? LearnerSettings.Defaults(userId);
        return Results.Ok(SettingsResponse.From(settings, learner.UiLanguage));
    }

    /// <summary>
    /// Changes the given fields (allowed values only) and, if any really changed, publishes
    /// <c>learner.settings-changed</c> with just those, in the same transaction.
    /// </summary>
    private static async Task<IResult> PatchSettingsAsync(
        SettingsPatch patch, ClaimsPrincipal user, LearnerDbContext db, Outbox outbox, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        if (SettingsRules.Validate(patch) is { Count: > 0 } errors)
        {
            return Results.ValidationProblem(errors);
        }

        if (await db.Learners.FirstOrDefaultAsync(l => l.UserId == userId, ct) is not { } learner)
        {
            return NotALearner();
        }

        var settings = await db.Settings.FirstOrDefaultAsync(s => s.UserId == userId, ct);
        if (settings is null)
        {
            settings = LearnerSettings.Defaults(userId);
            db.Settings.Add(settings);
        }

        if (SettingsRules.Apply(settings, learner, patch) is { } changed)
        {
            outbox.Add(db, changed, userId);
            await db.SaveChangesAsync(ct);
        }

        return Results.Ok(SettingsResponse.From(settings, learner.UiLanguage));
    }

    private static async Task<IResult> GetProfileAsync(ClaimsPrincipal user, LearnerDbContext db, CancellationToken ct) =>
        UserId(user) is not { } userId
            ? Results.Unauthorized()
            : await db.Learners.AsNoTracking().FirstOrDefaultAsync(l => l.UserId == userId, ct) is { } learner
                ? Results.Ok(ProfileResponse.From(learner))
                : NotALearner();

    private static async Task<IResult> PatchProfileAsync(ProfilePatch patch, ClaimsPrincipal user, LearnerDbContext db, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        var name = patch.DisplayName?.Trim();
        var errors = new Dictionary<string, string[]>();
        if (patch.DisplayName is not null && (name!.Length == 0 || name.Length > MaxNameLength))
        {
            errors["displayName"] = [$"1 to {MaxNameLength} characters."];
        }

        if (patch.NativeLanguage is not null && !SettingsRules.Languages.Contains(patch.NativeLanguage))
        {
            errors["nativeLanguage"] = [$"One of {string.Join(", ", SettingsRules.Languages)}."];
        }

        if (errors.Count > 0)
        {
            return Results.ValidationProblem(errors);
        }

        if (await db.Learners.FirstOrDefaultAsync(l => l.UserId == userId, ct) is not { } learner)
        {
            return NotALearner();
        }

        learner.DisplayName = name ?? learner.DisplayName;
        learner.NativeLanguage = patch.NativeLanguage ?? learner.NativeLanguage;
        await db.SaveChangesAsync(ct);
        return Results.Ok(ProfileResponse.From(learner));
    }

    /// <summary>The learner isn't there yet (identity's event still on its way) or was deleted.</summary>
    private static IResult NotALearner() =>
        Results.Problem(
            statusCode: StatusCodes.Status404NotFound,
            detail: "No learner for this account yet.",
            extensions: new Dictionary<string, object?> { ["code"] = "no-learner" });

    private static Guid? UserId(ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue("sub"), out var id) ? id : null;
}
