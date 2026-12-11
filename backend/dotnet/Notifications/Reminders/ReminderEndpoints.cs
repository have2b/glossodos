using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Notifications.Data;

namespace Notifications.Reminders;

/// <summary>The next reminders, as scheduled with the email provider.</summary>
public sealed record NextReminder(DateOnly Date, DateTimeOffset SendAt);

public sealed record RemindersResponse(bool Enabled, IReadOnlyList<NextReminder> Next);

public static class ReminderEndpoints
{
    public static void MapReminderEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/me/reminders", async (ClaimsPrincipal user, NotificationsDbContext db, TimeProvider time, CancellationToken ct) =>
        {
            if (!Guid.TryParse(user.FindFirstValue("sub"), out var userId))
            {
                return Results.Unauthorized();
            }

            var now = time.GetUtcNow();
            var schedule = await db.Schedules.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == userId, ct);
            var next = await db.Deliveries.AsNoTracking()
                .Where(d => d.UserId == userId && d.Status == DeliveryStatus.Scheduled && d.SendAt > now)
                .OrderBy(d => d.SendAt)
                .Select(d => new NextReminder(d.Date, d.SendAt))
                .ToListAsync(ct);
            return Results.Ok(new RemindersResponse(schedule?.Enabled ?? false, next));
        }).RequireAuthorization().WithTags("Reminders").WithName("GetReminders");
    }
}
