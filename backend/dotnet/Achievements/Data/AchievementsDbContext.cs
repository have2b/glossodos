using Glossodos.Messaging;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Achievements.Data;

/// <summary>A ticket's definition (seeded from <see cref="Tickets.Tickets.All"/>).</summary>
public sealed class TicketDefinitionRow
{
    public required string Code { get; set; }
    public required string Icon { get; set; }

    /// <summary>What is counted, e.g. <c>exams-passed</c>.</summary>
    public required string Rule { get; set; }

    public int Threshold { get; set; }
    public int Ordinal { get; set; }
}

/// <summary>A ticket a learner earned, once (key: user and code).</summary>
public sealed class UserTicket
{
    public Guid UserId { get; set; }
    public required string Code { get; set; }
    public DateTimeOffset EarnedAt { get; set; }

    /// <summary>The event that earned it.</summary>
    public Guid SourceEventId { get; set; }

    /// <summary>When the app showed it (the "ticket earned" toast); null until then.</summary>
    public DateTimeOffset? SeenAt { get; set; }
}

/// <summary>A number the rules keep per learner, e.g. lessons finished or the goal run.</summary>
public sealed class Counter
{
    public Guid UserId { get; set; }
    public required string Key { get; set; }
    public long Value { get; set; }
}

public sealed class AchievementsDbContext(DbContextOptions<AchievementsDbContext> options) : DbContext(options)
{
    public DbSet<TicketDefinitionRow> TicketDefinitions => Set<TicketDefinitionRow>();
    public DbSet<UserTicket> UserTickets => Set<UserTicket>();
    public DbSet<Counter> Counters => Set<Counter>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyMessaging();

        modelBuilder.Entity<TicketDefinitionRow>(e =>
        {
            e.ToTable("ticket_definitions");
            e.HasKey(t => t.Code);
            e.Property(t => t.Code).HasColumnName("code").HasMaxLength(32);
            e.Property(t => t.Icon).HasColumnName("icon").HasMaxLength(32);
            e.Property(t => t.Rule).HasColumnName("rule").HasMaxLength(32);
            e.Property(t => t.Threshold).HasColumnName("threshold");
            e.Property(t => t.Ordinal).HasColumnName("ordinal");
            e.HasData(Tickets.Tickets.All.Select(t => new TicketDefinitionRow
            {
                Code = t.Code,
                Icon = t.Icon,
                Rule = t.Rule,
                Threshold = t.Threshold,
                Ordinal = t.Ordinal,
            }));
        });

        modelBuilder.Entity<UserTicket>(e =>
        {
            e.ToTable("user_tickets");
            e.HasKey(t => new { t.UserId, t.Code });
            e.Property(t => t.UserId).HasColumnName("user_id");
            e.Property(t => t.Code).HasColumnName("code").HasMaxLength(32);
            e.Property(t => t.EarnedAt).HasColumnName("earned_at");
            e.Property(t => t.SourceEventId).HasColumnName("source_event_id");
            e.Property(t => t.SeenAt).HasColumnName("seen_at");
        });

        modelBuilder.Entity<Counter>(e =>
        {
            e.ToTable("counters");
            e.HasKey(c => new { c.UserId, c.Key });
            e.Property(c => c.UserId).HasColumnName("user_id");
            e.Property(c => c.Key).HasColumnName("key").HasMaxLength(80);
            e.Property(c => c.Value).HasColumnName("value");
        });
    }
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire's connection string.</summary>
internal sealed class AchievementsDbContextDesignTimeFactory : IDesignTimeDbContextFactory<AchievementsDbContext>
{
    public AchievementsDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<AchievementsDbContext>().UseNpgsql("Host=localhost;Database=achievements").Options);
}
