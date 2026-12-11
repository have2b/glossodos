using System.Security.Claims;
using System.Text;
using Glossodos.Identity.Data;
using Glossodos.Identity.Email;
using Glossodos.Identity.Events;
using Glossodos.Messaging;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;
using OpenIddict.Validation.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Glossodos.Identity.Account;

public sealed record RegisterRequest(string Email, string Password, string DisplayName, string? UiLanguage, string? NativeLanguage);

public sealed record MeResponse(Guid Id, string Name, string Email, string UiLanguage, string NativeLanguage);

public sealed record ForgotPasswordRequest(string Email);

public sealed record ResetPasswordRequest(string Email, string Token, string Password);

public sealed record PasskeySummary(string Id, string? Name, DateTimeOffset CreatedAt);

public sealed record SignInMethods(bool Password, IReadOnlyList<PasskeySummary> Passkeys, IReadOnlyList<string> Providers);

public static class AccountEndpoints
{
    /// <summary>Languages the app ships in; anything else falls back to English.</summary>
    private static readonly HashSet<string> Languages = new(StringComparer.OrdinalIgnoreCase) { "vi", "en", "de" };

    public static IEndpointRouteBuilder MapAccountEndpoints(this IEndpointRouteBuilder app)
    {
        var gatewayOnly = app.MapGroup("").AddEndpointFilter<GatewayOnly>();
        gatewayOnly.MapPost("/register", RegisterAsync);
        gatewayOnly.MapPost("/password/forgot", ForgotPasswordAsync);
        gatewayOnly.MapPost("/password/reset", ResetPasswordAsync);

        var signedIn = app.MapGroup("").RequireAuthorization();
        signedIn.MapGet("/me", MeAsync);
        signedIn.MapGet("/methods", MethodsAsync);
        signedIn.MapDelete("/account", DeleteAccountAsync);
        return app;
    }

    internal static string Language(string? code) =>
        code is not null && Languages.Contains(code) ? code.ToLowerInvariant() : "en";

    /// <summary>The signed-in user (from the access token's <c>sub</c>), or null if the account is gone.</summary>
    internal static async Task<AppUser?> CurrentUserAsync(ClaimsPrincipal principal, UserManager<AppUser> users) =>
        principal.GetClaim(Claims.Subject) is { } id ? await users.FindByIdAsync(id) : null;

    private static async Task<IResult> RegisterAsync(
        RegisterRequest request, IdentityDb db, UserManager<AppUser> users, Outbox outbox, TimeProvider time, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.DisplayName))
        {
            return Problems.Validation("displayName", ["A name is required."]);
        }

        var user = new AppUser
        {
            UserName = request.Email,
            Email = request.Email,
            DisplayName = request.DisplayName.Trim(),
            UiLanguage = Language(request.UiLanguage),
            NativeLanguage = Language(request.NativeLanguage ?? request.UiLanguage),
            CreatedAt = time.GetUtcNow(),
        };

        // The account and its user-registered event commit together (or not at all).
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var result = await users.CreateAsync(user, request.Password);
            if (!result.Succeeded)
            {
                return RegistrationFailed(result);
            }

            outbox.Add(db, new UserRegistered(user.Id, user.DisplayName, user.NativeLanguage, user.UiLanguage, user.CreatedAt), user.Id);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return Results.Created("/me", ToMe(user));
        });
    }

    private static IResult RegistrationFailed(IdentityResult result)
    {
        var codes = result.Errors.Select(e => e.Code).ToHashSet();
        if (codes.Contains(nameof(IdentityErrorDescriber.DuplicateEmail)) || codes.Contains(nameof(IdentityErrorDescriber.DuplicateUserName)))
        {
            return Problems.Status(StatusCodes.Status409Conflict, ErrorCodes.EmailTaken, "This email already has an account.");
        }

        var emailErrors = result.Errors.Where(e => e.Code.Contains("Email", StringComparison.Ordinal) || e.Code.Contains("UserName", StringComparison.Ordinal)).ToList();
        return emailErrors.Count > 0
            ? Problems.Validation("email", emailErrors.Select(e => e.Description))
            : Problems.Validation("password", result.Errors.Select(e => e.Description));
    }

    private static async Task<IResult> MeAsync(ClaimsPrincipal principal, UserManager<AppUser> users) =>
        await CurrentUserAsync(principal, users) is { } user ? Results.Ok(ToMe(user)) : Results.Unauthorized();

    private static MeResponse ToMe(AppUser user) =>
        new(user.Id, user.DisplayName, user.Email ?? "", user.UiLanguage, user.NativeLanguage);

    private static async Task<IResult> MethodsAsync(ClaimsPrincipal principal, UserManager<AppUser> users)
    {
        if (await CurrentUserAsync(principal, users) is not { } user)
        {
            return Results.Unauthorized();
        }

        var passkeys = await users.GetPasskeysAsync(user);
        return Results.Ok(new SignInMethods(
            await users.HasPasswordAsync(user),
            [.. passkeys.Select(p => new PasskeySummary(WebEncoders.Base64UrlEncode(p.CredentialId), p.Name, p.CreatedAt))],
            []));
    }

    /// <summary>Always 202, so the answer doesn't tell whether an account exists.</summary>
    private static async Task<IResult> ForgotPasswordAsync(
        ForgotPasswordRequest request, UserManager<AppUser> users, IMailSender mail, IOptions<IdentitySettings> settings, CancellationToken ct)
    {
        var user = await users.FindByEmailAsync(request.Email);
        if (user?.Email is not null)
        {
            var token = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(await users.GeneratePasswordResetTokenAsync(user)));
            var link = QueryHelpers.AddQueryString(
                settings.Value.PublicOrigin.TrimEnd('/') + "/auth/reset",
                new Dictionary<string, string?> { ["email"] = user.Email, ["token"] = token });
            await mail.SendAsync(ResetPasswordMail.Create(user.Email, user.DisplayName, user.UiLanguage, link), ct);
        }

        return Results.Accepted();
    }

    private static async Task<IResult> ResetPasswordAsync(
        ResetPasswordRequest request, UserManager<AppUser> users, IOpenIddictTokenManager tokens, CancellationToken ct)
    {
        var user = await users.FindByEmailAsync(request.Email);
        string token;
        try
        {
            token = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(request.Token));
        }
        catch (FormatException)
        {
            return Problems.Status(StatusCodes.Status400BadRequest, ErrorCodes.InvalidResetToken);
        }

        if (user is null)
        {
            return Problems.Status(StatusCodes.Status400BadRequest, ErrorCodes.InvalidResetToken);
        }

        var result = await users.ResetPasswordAsync(user, token, request.Password);
        if (!result.Succeeded)
        {
            return result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken))
                ? Problems.Status(StatusCodes.Status400BadRequest, ErrorCodes.InvalidResetToken)
                : Problems.Validation("password", result.Errors.Select(e => e.Description));
        }

        // A reset ends the lockout and every existing session.
        await users.SetLockoutEndDateAsync(user, null);
        await users.ResetAccessFailedCountAsync(user);
        await tokens.RevokeBySubjectAsync(user.Id.ToString(), ct);
        return Results.NoContent();
    }

    /// <summary>Needs a sign-in in the last 5 minutes (403 <c>reauth-required</c>): the app asks to sign in again.</summary>
    private static async Task<IResult> DeleteAccountAsync(
        ClaimsPrincipal principal, IdentityDb db, UserManager<AppUser> users, Outbox outbox, IOpenIddictTokenManager tokens,
        IOpenIddictAuthorizationManager authorizations, TimeProvider time, CancellationToken ct)
    {
        if (await CurrentUserAsync(principal, users) is not { } user)
        {
            return Results.Unauthorized();
        }

        if (!SignInRules.SignedInRecently(principal, time.GetUtcNow()))
        {
            return SignInMethodEndpoints.ReauthRequired();
        }

        var strategy = db.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            outbox.Add(db, new AccountDeleted(user.Id), user.Id);
            await db.SaveChangesAsync(ct);
            var result = await users.DeleteAsync(user);
            if (!result.Succeeded)
            {
                throw new InvalidOperationException($"Deleting user {user.Id} failed: {string.Join(", ", result.Errors.Select(e => e.Code))}");
            }

            // Not only revoked: reference refresh tokens keep the user's claims (name, email) in their payload,
            // and the ad-hoc authorizations behind them name the user too.
            var subject = user.Id.ToString();
            var owned = new List<object>();
            await foreach (var token in tokens.FindBySubjectAsync(subject, ct))
            {
                owned.Add(token);
            }

            foreach (var token in owned)
            {
                await tokens.DeleteAsync(token, ct);
            }

            owned.Clear();
            await foreach (var authorization in authorizations.FindBySubjectAsync(subject, ct))
            {
                owned.Add(authorization);
            }

            foreach (var authorization in owned)
            {
                await authorizations.DeleteAsync(authorization, ct);
            }

            await tx.CommitAsync(ct);
        });

        return Results.NoContent();
    }

    /// <summary>The default policy: a valid access token from this server.</summary>
    public const string BearerScheme = OpenIddictValidationAspNetCoreDefaults.AuthenticationScheme;
}
