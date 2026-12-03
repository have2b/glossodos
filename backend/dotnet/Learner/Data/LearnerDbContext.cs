using Glossodos.Messaging;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Learner.Data;

/// <summary>A learner: created from identity.user-registered, deleted with identity.account-deleted.</summary>
public sealed class LearnerProfile
{
    public Guid UserId { get; set; }

    /// <summary>The Glossodos pass number, <c>NNNN-YYYY</c> (per-year counter and the year of sign-up).</summary>
    public required string PassNumber { get; set; }

    public required string DisplayName { get; set; }

    public required string NativeLanguage { get; set; }

    public required string UiLanguage { get; set; }

    /// <summary>When the account was created (the pass's "since" date).</summary>
    public DateTimeOffset CreatedAt { get; set; }
}

public static class EnrollmentStatus
{
    public const string Active = "active";
    public const string Completed = "completed";
}

/// <summary>A line the learner follows, and where they are on it.</summary>
public sealed class Enrollment
{
    public Guid UserId { get; set; }

    /// <summary>The catalog course id (<c>de-a1</c>).</summary>
    public required string CourseId { get; set; }

    public DateTimeOffset EnrolledAt { get; set; }

    /// <summary>Last time the learner did something on this line; the Lines page opens the most recent one.</summary>
    public DateTimeOffset LastActiveAt { get; set; }

    /// <summary>The "you are here" station: stations before it are done, later ones locked.</summary>
    public required string CurrentStationId { get; set; }

    /// <summary><see cref="EnrollmentStatus.Active"/>, or <see cref="EnrollmentStatus.Completed"/> once the last station is done.</summary>
    public string Status { get; set; } = EnrollmentStatus.Active;
}

/// <summary>Results per station (written by practice events from phase 3 on).</summary>
public sealed class StationProgress
{
    public Guid UserId { get; set; }
    public required string StationId { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }

    /// <summary>Best share of correct answers, 0–1.</summary>
    public decimal? BestScore { get; set; }

    public int Attempts { get; set; }
}

/// <summary>Last pass number handed out per year.</summary>
public sealed class PassNumberCounter
{
    public int Year { get; set; }
    public int Last { get; set; }
}

public sealed class LearnerDbContext(DbContextOptions<LearnerDbContext> options) : DbContext(options)
{
    public DbSet<LearnerProfile> Learners => Set<LearnerProfile>();
    public DbSet<Enrollment> Enrollments => Set<Enrollment>();
    public DbSet<StationProgress> StationProgress => Set<StationProgress>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyMessaging();

        modelBuilder.Entity<LearnerProfile>(e =>
        {
            e.ToTable("learners");
            e.HasKey(l => l.UserId);
            e.Property(l => l.UserId).HasColumnName("user_id").ValueGeneratedNever();
            e.Property(l => l.PassNumber).HasColumnName("pass_number").HasMaxLength(16);
            e.HasIndex(l => l.PassNumber).IsUnique();
            e.Property(l => l.DisplayName).HasColumnName("display_name").HasMaxLength(100);
            e.Property(l => l.NativeLanguage).HasColumnName("native_language").HasMaxLength(16);
            e.Property(l => l.UiLanguage).HasColumnName("ui_language").HasMaxLength(16);
            e.Property(l => l.CreatedAt).HasColumnName("created_at");
        });

        modelBuilder.Entity<Enrollment>(e =>
        {
            e.ToTable("enrollments");
            e.HasKey(x => new { x.UserId, x.CourseId });
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.CourseId).HasColumnName("course_id").HasMaxLength(64);
            e.Property(x => x.EnrolledAt).HasColumnName("enrolled_at");
            e.Property(x => x.LastActiveAt).HasColumnName("last_active_at");
            e.Property(x => x.CurrentStationId).HasColumnName("current_station_id").HasMaxLength(100);
            e.Property(x => x.Status).HasColumnName("status").HasMaxLength(16);
        });

        modelBuilder.Entity<StationProgress>(e =>
        {
            e.ToTable("station_progress");
            e.HasKey(x => new { x.UserId, x.StationId });
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.StationId).HasColumnName("station_id").HasMaxLength(100);
            e.Property(x => x.CompletedAt).HasColumnName("completed_at");
            e.Property(x => x.BestScore).HasColumnName("best_score").HasPrecision(4, 3);
            e.Property(x => x.Attempts).HasColumnName("attempts");
        });

        modelBuilder.Entity<PassNumberCounter>(e =>
        {
            e.ToTable("pass_number_counters");
            e.HasKey(c => c.Year);
            e.Property(c => c.Year).HasColumnName("year").ValueGeneratedNever();
            e.Property(c => c.Last).HasColumnName("last");
        });
    }
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire's connection string (migrations don't connect).</summary>
internal sealed class LearnerDbContextDesignTimeFactory : IDesignTimeDbContextFactory<LearnerDbContext>
{
    public LearnerDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<LearnerDbContext>().UseNpgsql("Host=localhost;Database=learner").Options);
}
