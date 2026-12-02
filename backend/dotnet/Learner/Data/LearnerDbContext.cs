using Glossodos.Messaging;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Learner.Data;

public sealed class LearnerDbContext(DbContextOptions<LearnerDbContext> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder modelBuilder) => modelBuilder.ApplyMessaging();
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire's connection string (migrations don't connect).</summary>
internal sealed class LearnerDbContextDesignTimeFactory : IDesignTimeDbContextFactory<LearnerDbContext>
{
    public LearnerDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<LearnerDbContext>().UseNpgsql("Host=localhost;Database=learner").Options);
}
