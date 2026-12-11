using Glossodos.Messaging;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Notifications.Data;

/// <summary>A learner's reminder settings, kept from learner's and identity's events.</summary>
public sealed class Schedule
{
    public Guid UserId { get; set; }

    public bool Enabled { get; set; }

    /// <summary>Local time of day the reminder goes out (learner's default, 19:00).</summary>
    public TimeOnly Time { get; set; } = new(19, 0);

    /// <summary>IANA time zone, e.g. <c>Asia/Ho_Chi_Minh</c>.</summary>
    public string Timezone { get; set; } = "UTC";

    /// <summary>The email's language: <c>en</c>, <c>vi</c> or <c>de</c>.</summary>
    public string Language { get; set; } = "en";

    /// <summary>The learner's last local day with XP: no reminder that day.</summary>
    public DateOnly? LastActive { get; set; }

    /// <summary>The account was deleted: cancel everything, then forget the learner.</summary>
    public bool Deleted { get; set; }

    /// <summary>Set when something changed; the reconciler plans the reminders again from then on.</summary>
    public DateTimeOffset? DirtyAt { get; set; }
}

public static class DeliveryStatus
{
    /// <summary>Written before asking the email provider, so a crash in between is cleaned up.</summary>
    public const string Pending = "pending";
    public const string Scheduled = "scheduled";
    public const string Cancelled = "cancelled";
}

/// <summary>A reminder handed to the email provider. Its id is the provider's batch id (for cancelling).</summary>
public sealed class Delivery
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }

    /// <summary>The learner's local day it is for.</summary>
    public DateOnly Date { get; set; }

    public DateTimeOffset SendAt { get; set; }
    public string Status { get; set; } = DeliveryStatus.Pending;
}

public sealed class NotificationsDbContext(DbContextOptions<NotificationsDbContext> options) : DbContext(options)
{
    public DbSet<Schedule> Schedules => Set<Schedule>();
    public DbSet<Delivery> Deliveries => Set<Delivery>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyMessaging();

        modelBuilder.Entity<Schedule>(e =>
        {
            e.ToTable("schedules");
            e.HasKey(s => s.UserId);
            e.Property(s => s.UserId).HasColumnName("user_id").ValueGeneratedNever();
            e.Property(s => s.Enabled).HasColumnName("enabled");
            e.Property(s => s.Time).HasColumnName("time");
            e.Property(s => s.Timezone).HasColumnName("timezone").HasMaxLength(64);
            e.Property(s => s.Language).HasColumnName("language").HasMaxLength(8);
            e.Property(s => s.LastActive).HasColumnName("last_active");
            e.Property(s => s.Deleted).HasColumnName("deleted");
            e.Property(s => s.DirtyAt).HasColumnName("dirty_at");
            e.HasIndex(s => s.DirtyAt).HasFilter("dirty_at IS NOT NULL");
        });

        modelBuilder.Entity<Delivery>(e =>
        {
            e.ToTable("deliveries");
            e.HasKey(d => d.Id);
            e.Property(d => d.Id).HasColumnName("id").ValueGeneratedNever();
            e.Property(d => d.UserId).HasColumnName("user_id");
            e.Property(d => d.Date).HasColumnName("date");
            e.Property(d => d.SendAt).HasColumnName("send_at");
            e.Property(d => d.Status).HasColumnName("status").HasMaxLength(16);
            e.HasIndex(d => new { d.UserId, d.SendAt });
        });
    }
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire's connection string.</summary>
internal sealed class NotificationsDbContextDesignTimeFactory : IDesignTimeDbContextFactory<NotificationsDbContext>
{
    public NotificationsDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<NotificationsDbContext>().UseNpgsql("Host=localhost;Database=notifications").Options);
}
