using Glossodos.Identity.Data;
using Microsoft.AspNetCore.Identity;

namespace Glossodos.Identity.Account;

/// <summary>Who a user is, for services that email them (notifications). Never reachable from the browser.</summary>
public sealed record ContactResponse(string Email, string Name);

public static class InternalEndpoints
{
    public static void MapInternalIdentityEndpoints(this IEndpointRouteBuilder app) =>
        app.MapInternalGroup().MapGet("/users/{id:guid}/contact", async (Guid id, UserManager<AppUser> users) =>
            await users.FindByIdAsync(id.ToString()) is { Email: { Length: > 0 } email } user
                ? Results.Ok(new ContactResponse(email, user.DisplayName))
                : Results.NotFound());
}
