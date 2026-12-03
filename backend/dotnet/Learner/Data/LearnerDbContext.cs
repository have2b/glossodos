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

/// <summary>Last pass number handed out per year.</summary>
public sealed class PassNumberCounter
{
    public int Year { get; set; }
    public int Last { get; set; }
}

public sealed class LearnerDbContext(DbContextOptions<LearnerDbContext> options) : DbContext(options)
{
    public DbSet<LearnerProfile> Learners => Set<LearnerProfile>();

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
