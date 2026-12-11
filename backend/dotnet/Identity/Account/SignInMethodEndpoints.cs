using System.Security.Claims;
using Glossodos.Identity.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using OpenIddict.Abstractions;

namespace Glossodos.Identity.Account;

public sealed record RenamePasskeyRequest(string Name);

/// <summary>Changing a password needs the current one; setting a first password needs a recent sign-in.</summary>
public sealed record SetPasswordRequest(string? CurrentPassword, string NewPassword);

/// <summary>
/// The signed-in user's ways in: passkeys (rename, remove) and the password (set, change, remove). The last
/// method can't be removed, and removing one or adding a password needs a sign-in in the last 5 minutes.
/// </summary>
public static class SignInMethodEndpoints
{
    public const int MaxPasskeyName = 60;

    public static IEndpointRouteBuilder MapSignInMethodEndpoints(this IEndpointRouteBuilder app)
    {
        var methods = app.MapGroup("/methods").RequireAuthorization();
        methods.MapPatch("/passkeys/{id}", RenamePasskeyAsync);
        methods.MapDelete("/passkeys/{id}", RemovePasskeyAsync);
        methods.MapPut("/password", SetPasswordAsync);
        methods.MapDelete("/password", RemovePasswordAsync);
        return app;
    }

    private static async Task<IResult> RenamePasskeyAsync(
        string id, RenamePasskeyRequest request, ClaimsPrincipal principal, UserManager<AppUser> users)
    {
        if (await AccountEndpoints.CurrentUserAsync(principal, users) is not { } user)
        {
            return Results.Unauthorized();
        }

        var name = request.Name?.Trim() ?? "";
        if (name.Length is 0 or > MaxPasskeyName)
        {
            return Problems.Validation("name", [$"A name of 1 to {MaxPasskeyName} characters is required."]);
        }

        if (await FindPasskeyAsync(users, user, id) is not { } passkey)
        {
            return Problems.Status(StatusCodes.Status404NotFound, ErrorCodes.NoPasskey);
        }

        passkey.Name = name;
        var saved = await users.AddOrUpdatePasskeyAsync(user, passkey);
        return saved.Succeeded ? Results.NoContent() : Problems.Status(StatusCodes.Status400BadRequest, ErrorCodes.InvalidPasskey);
    }

    private static async Task<IResult> RemovePasskeyAsync(
        string id, ClaimsPrincipal principal, UserManager<AppUser> users, TimeProvider time)
    {
        if (await AccountEndpoints.CurrentUserAsync(principal, users) is not { } user)
        {
            return Results.Unauthorized();
        }

        if (!SignInRules.SignedInRecently(principal, time.GetUtcNow()))
        {
            return ReauthRequired();
        }

        if (await FindPasskeyAsync(users, user, id) is not { } passkey)
        {
            return Problems.Status(StatusCodes.Status404NotFound, ErrorCodes.NoPasskey);
        }

        var passkeys = (await users.GetPasskeysAsync(user)).Count;
        if (!SignInRules.CanRemovePasskey(await users.HasPasswordAsync(user), passkeys))
        {
            return LastMethod();
        }

        var removed = await users.RemovePasskeyAsync(user, passkey.CredentialId);
        return removed.Succeeded ? Results.NoContent() : Problems.Status(StatusCodes.Status400BadRequest, ErrorCodes.InvalidPasskey);
    }

    private static async Task<IResult> SetPasswordAsync(
        SetPasswordRequest request, ClaimsPrincipal principal, UserManager<AppUser> users, TimeProvider time)
    {
        if (await AccountEndpoints.CurrentUserAsync(principal, users) is not { } user)
        {
            return Results.Unauthorized();
        }

        IdentityResult result;
        if (await users.HasPasswordAsync(user))
        {
            if (string.IsNullOrEmpty(request.CurrentPassword) || !await users.CheckPasswordAsync(user, request.CurrentPassword))
            {
                return Problems.Validation("currentPassword", ["The current password is wrong."], ErrorCodes.InvalidCredentials);
            }

            result = await users.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword ?? "");
        }
        else
        {
            if (!SignInRules.SignedInRecently(principal, time.GetUtcNow()))
            {
                return ReauthRequired();
            }

            result = await users.AddPasswordAsync(user, request.NewPassword ?? "");
        }

        return result.Succeeded
            ? Results.NoContent()
            : Problems.Validation("newPassword", result.Errors.Select(e => e.Description));
    }

    private static async Task<IResult> RemovePasswordAsync(ClaimsPrincipal principal, UserManager<AppUser> users, TimeProvider time)
    {
        if (await AccountEndpoints.CurrentUserAsync(principal, users) is not { } user)
        {
            return Results.Unauthorized();
        }

        if (!SignInRules.SignedInRecently(principal, time.GetUtcNow()))
        {
            return ReauthRequired();
        }

        var hasPassword = await users.HasPasswordAsync(user);
        if (!hasPassword)
        {
            return Results.NoContent();
        }

        if (!SignInRules.CanRemovePassword(hasPassword, (await users.GetPasskeysAsync(user)).Count))
        {
            return LastMethod();
        }

        var removed = await users.RemovePasswordAsync(user);
        return removed.Succeeded ? Results.NoContent() : Problems.Validation("password", removed.Errors.Select(e => e.Description));
    }

    private static async Task<UserPasskeyInfo?> FindPasskeyAsync(UserManager<AppUser> users, AppUser user, string id)
    {
        byte[] credentialId;
        try
        {
            credentialId = WebEncoders.Base64UrlDecode(id);
        }
        catch (FormatException)
        {
            return null;
        }

        return await users.GetPasskeyAsync(user, credentialId);
    }

    internal static IResult ReauthRequired() =>
        Problems.Status(StatusCodes.Status403Forbidden, ErrorCodes.ReauthRequired, "Sign in again to make this change.");

    private static IResult LastMethod() =>
        Problems.Status(StatusCodes.Status409Conflict, ErrorCodes.LastMethod, "This is the only way into the account.");
}
