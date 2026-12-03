using System.Security.Claims;
using Learner.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Learner.Lines;

/// <summary>The lines a learner follows, and the state of every station on them.</summary>
public static class EnrollmentEndpoints
{
    public static void MapEnrollmentEndpoints(this IEndpointRouteBuilder app)
    {
        var me = app.MapGroup("/me").RequireAuthorization().WithTags("Enrollments").AddEndpointFilter(CatalogUnavailable);
        me.MapGet("/enrollments", ListAsync).WithName("ListEnrollments");
        me.MapPost("/enrollments", EnrollAsync).WithName("Enroll");
        me.MapGet("/courses/{id}/stations", GetStationsAsync).WithName("GetStationStates");

        app.MapInternalGroup().AddEndpointFilter(CatalogUnavailable)
            .MapGet("/users/{userId:guid}/stations/{stationId}/access", GetAccessAsync);
    }

    /// <summary>Catalog down or asleep (after the client's retries): 503 with code <c>catalog-unavailable</c>.</summary>
    private static async ValueTask<object?> CatalogUnavailable(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        try
        {
            return await next(context);
        }
        catch (Exception e) when (e is HttpRequestException or Polly.ExecutionRejectedException)
        {
            return Problem(StatusCodes.Status503ServiceUnavailable, "catalog-unavailable", "The course catalog is not reachable right now.");
        }
    }

    private static async Task<IResult> ListAsync(ClaimsPrincipal user, LearnerDbContext db, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        var enrollments = await db.Enrollments.AsNoTracking()
            .Where(e => e.UserId == userId)
            .OrderByDescending(e => e.LastActiveAt).ThenBy(e => e.CourseId)
            .ToListAsync(ct);
        return TypedResults.Ok(enrollments.Select(EnrollmentResponse.From).ToList());
    }

    private static async Task<IResult> EnrollAsync(
        EnrollRequest request, ClaimsPrincipal user, LearnerDbContext db, CatalogClient catalog, TimeProvider time, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        if (string.IsNullOrWhiteSpace(request.CourseId))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["courseId"] = ["Required."] });
        }

        if (await FindAsync(db, userId, request.CourseId, ct) is { } existing)
        {
            return TypedResults.Ok(EnrollmentResponse.From(existing));
        }

        var outline = await catalog.OutlineAsync(request.CourseId, ct);
        if (outline is null || outline.Stations.Count == 0)
        {
            return Problem(StatusCodes.Status404NotFound, "unknown-course", $"There is no course {request.CourseId}.");
        }

        var now = time.GetUtcNow();
        var enrollment = new Enrollment
        {
            UserId = userId,
            CourseId = outline.CourseId,
            EnrolledAt = now,
            LastActiveAt = now,
            CurrentStationId = outline.Stations[0].Id,
        };
        db.Enrollments.Add(enrollment);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // A second request enrolled in the same course at the same moment: that enrollment stands.
            db.ChangeTracker.Clear();
            return TypedResults.Ok(EnrollmentResponse.From((await FindAsync(db, userId, request.CourseId, ct))!));
        }

        return TypedResults.Created($"/me/enrollments/{Uri.EscapeDataString(enrollment.CourseId)}", EnrollmentResponse.From(enrollment));
    }

    private static async Task<IResult> GetStationsAsync(string id, ClaimsPrincipal user, LearnerDbContext db, CatalogClient catalog, CancellationToken ct)
    {
        if (UserId(user) is not { } userId)
        {
            return Results.Unauthorized();
        }

        if (await FindAsync(db, userId, id, ct) is not { } enrollment)
        {
            return Problem(StatusCodes.Status404NotFound, AccessReason.NotEnrolled, $"Not enrolled in {id}.");
        }

        if (await catalog.OutlineAsync(id, ct) is not { } outline)
        {
            return Problem(StatusCodes.Status404NotFound, "unknown-course", $"There is no course {id}.");
        }

        var states = StationStates.Compute(outline, enrollment.CurrentStationId, enrollment.Status == EnrollmentStatus.Completed);
        return TypedResults.Ok(new StationStatesResponse(id, enrollment.Status, states.CurrentStationId, states.Stations, states.Summary));
    }

    /// <summary>For practice (phase 3): may this user start this station?</summary>
    private static async Task<IResult> GetAccessAsync(Guid userId, string stationId, LearnerDbContext db, CatalogClient catalog, CancellationToken ct)
    {
        if (await catalog.StationAsync(stationId, ct) is not { } station)
        {
            return TypedResults.Ok(new StationAccess(false, AccessReason.UnknownStation));
        }

        if (await FindAsync(db, userId, station.CourseId, ct) is not { } enrollment)
        {
            return TypedResults.Ok(new StationAccess(false, AccessReason.NotEnrolled));
        }

        var outline = await catalog.OutlineAsync(station.CourseId, ct);
        return TypedResults.Ok(outline is null
            ? new StationAccess(false, AccessReason.UnknownStation)
            : StationStates.Access(outline, enrollment.CurrentStationId, enrollment.Status == EnrollmentStatus.Completed, stationId));
    }

    private static Task<Enrollment?> FindAsync(LearnerDbContext db, Guid userId, string courseId, CancellationToken ct) =>
        db.Enrollments.AsNoTracking().FirstOrDefaultAsync(e => e.UserId == userId && e.CourseId == courseId, ct);

    private static Guid? UserId(ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue("sub"), out var id) ? id : null;

    private static IResult Problem(int status, string code, string detail) =>
        Results.Problem(statusCode: status, detail: detail, extensions: new Dictionary<string, object?> { ["code"] = code });
}

public sealed record EnrollRequest(string? CourseId);

public sealed record EnrollmentResponse(string CourseId, string CurrentStationId, string Status, DateTimeOffset EnrolledAt, DateTimeOffset LastActiveAt)
{
    public static EnrollmentResponse From(Enrollment e) => new(e.CourseId, e.CurrentStationId, e.Status, e.EnrolledAt, e.LastActiveAt);
}

public sealed record StationStatesResponse(
    string CourseId, string Status, string? CurrentStationId, IReadOnlyList<StationStateItem> Stations, LineSummary Summary);
