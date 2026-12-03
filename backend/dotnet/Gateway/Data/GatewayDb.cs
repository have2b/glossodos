using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Gateway.Data;

/// <summary>
/// Only the ASP.NET Data Protection keys that encrypt the session cookie, so sessions survive restarts
/// and work across gateway instances.
/// </summary>
public sealed class GatewayDb(DbContextOptions<GatewayDb> options) : DbContext(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire's connection string (migrations don't connect).</summary>
internal sealed class GatewayDbDesignTimeFactory : IDesignTimeDbContextFactory<GatewayDb>
{
    public GatewayDb CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<GatewayDb>().UseNpgsql("Host=localhost;Database=gateway").Options);
}
