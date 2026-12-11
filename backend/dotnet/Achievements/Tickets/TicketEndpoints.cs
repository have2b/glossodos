using System.Security.Claims;
using Achievements.Data;
using Microsoft.EntityFrameworkCore;

namespace Achievements.Tickets;

/// <summary>One ticket on the Profile page: earned or still locked.</summary>
public sealed record TicketView(string Code, string Icon, int Threshold, bool Earned, DateTimeOffset? EarnedAt);

public sealed record TicketsResponse(IReadOnlyList<TicketView> Tickets, int Earned, int Total);

public static class TicketEndpoints
{
    public static void MapTicketEndpoints(this IEndpointRouteBuilder app)
    {
        var me = app.MapGroup("/me/tickets").RequireAuthorization().WithTags("Tickets");
        me.MapGet("/", ListAsync).WithName("ListTickets");
        me.MapGet("/new", NewAsync).WithName("NewTickets");
        me.MapPost("/seen", SeenAsync).WithName("MarkTicketsSeen");
    }

    /// <summary>Every ticket, in order, with whether and when the learner earned it.</summary>
    private static async Task<IResult> ListAsync(ClaimsPrincipal user, AchievementsDbContext db, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        var definitions = await db.TicketDefinitions.AsNoTracking().OrderBy(t => t.Ordinal).ToListAsync(ct);
        var earned = await db.UserTickets.AsNoTracking().Where(t => t.UserId == userId)
            .ToDictionaryAsync(t => t.Code, t => t.EarnedAt, ct);
        var tickets = definitions
            .Select(d => new TicketView(d.Code, d.Icon, d.Threshold, earned.ContainsKey(d.Code), earned.TryGetValue(d.Code, out var at) ? at : null))
            .ToList();
        return Results.Ok(new TicketsResponse(tickets, tickets.Count(t => t.Earned), tickets.Count));
    }

    /// <summary>Tickets earned but not shown yet, oldest first: the app toasts them, then marks them seen.</summary>
    private static async Task<IResult> NewAsync(ClaimsPrincipal user, AchievementsDbContext db, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        var fresh = await (
            from t in db.UserTickets.AsNoTracking()
            join d in db.TicketDefinitions.AsNoTracking() on t.Code equals d.Code
            where t.UserId == userId && t.SeenAt == null
            orderby t.EarnedAt, d.Ordinal
            select new TicketView(d.Code, d.Icon, d.Threshold, true, t.EarnedAt)).ToListAsync(ct);
        return Results.Ok(fresh);
    }

    /// <summary>Marks the given tickets (or all new ones, without a body) as shown.</summary>
    private static async Task<IResult> SeenAsync(SeenRequest? request, ClaimsPrincipal user, AchievementsDbContext db, TimeProvider time, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        var codes = request?.Codes;
        var now = time.GetUtcNow();
        await db.UserTickets
            .Where(t => t.UserId == userId && t.SeenAt == null && (codes == null || codes.Contains(t.Code)))
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.SeenAt, now), ct);
        return Results.NoContent();
    }

    private static Guid? UserId(ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue("sub"), out var id) ? id : null;
}

public sealed record SeenRequest(IReadOnlyList<string>? Codes);
