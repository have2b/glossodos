using Glossodos.Messaging;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Glossodos.Identity.Data;

/// <summary>An account. The user name is the email address.</summary>
public sealed class AppUser : IdentityUser<Guid>
{
    public AppUser()
    {
        Id = Guid.CreateVersion7();
        SecurityStamp = Guid.NewGuid().ToString();
    }

    public required string DisplayName { get; set; }

    /// <summary>BCP 47 code of the learner's own language (<c>vi</c>, <c>en</c>, <c>de</c>).</summary>
    public required string NativeLanguage { get; set; }

    /// <summary>Language the app and emails use for this user.</summary>
    public required string UiLanguage { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// Accounts and passkeys (ASP.NET Core Identity), OpenIddict's applications / tokens, Data Protection
/// keys (so reset links and passkey state survive restarts) and the outbox.
/// </summary>
public sealed class IdentityDb(DbContextOptions<IdentityDb> options)
    : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();


    protected override void OnModelCreating(ModelBuilder builder)
    {
        // The Identity schema version (3: with passkeys) comes from IdentityOptions.Stores.SchemaVersion.
        base.OnModelCreating(builder);
        builder.ApplyMessaging();

        builder.Entity<AppUser>(e =>
        {
            e.Property(u => u.DisplayName).HasMaxLength(100);
            e.Property(u => u.NativeLanguage).HasMaxLength(16);
            e.Property(u => u.UiLanguage).HasMaxLength(16);
        });
    }
}

/// <summary>
/// Lets <c>dotnet ef</c> build the model without Aspire's connection string (migrations don't connect).
/// Identity reads its schema version from the app's <c>IdentityOptions</c>, so they're provided here too.
/// </summary>
internal sealed class IdentityDbDesignTimeFactory : IDesignTimeDbContextFactory<IdentityDb>
{
    public IdentityDb CreateDbContext(string[] args)
    {
        var appServices = new ServiceCollection()
            .Configure<IdentityOptions>(o => o.Stores.SchemaVersion = IdentitySchemaVersions.Version3)
            .BuildServiceProvider();
        return new(new DbContextOptionsBuilder<IdentityDb>()
            .UseNpgsql("Host=localhost;Database=identity")
            .UseOpenIddict()
            .UseApplicationServiceProvider(appServices)
            .Options);
    }
}
