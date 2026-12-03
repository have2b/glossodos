using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Catalog.Data;

public sealed class CatalogDb(DbContextOptions<CatalogDb> options) : DbContext(options)
{
    public DbSet<Language> Languages => Set<Language>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<Station> Stations => Set<Station>();
    public DbSet<Word> Words => Set<Word>();
    public DbSet<WordTranslation> WordTranslations => Set<WordTranslation>();
    public DbSet<WordExample> WordExamples => Set<WordExample>();
    public DbSet<StationWord> StationWords => Set<StationWord>();
    public DbSet<Exercise> Exercises => Set<Exercise>();
    public DbSet<WordOfDay> WordsOfDay => Set<WordOfDay>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Language>(e =>
        {
            e.ToTable("languages");
            e.HasKey(l => l.Code);
            e.Property(l => l.Code).HasColumnName("code").HasMaxLength(8);
            e.Property(l => l.NativeName).HasColumnName("native_name").HasMaxLength(64);
        });

        modelBuilder.Entity<Course>(e =>
        {
            e.ToTable("courses");
            e.HasKey(c => c.Id);
            e.Property(c => c.Id).HasColumnName("id").HasMaxLength(64);
            e.Property(c => c.TargetLanguage).HasColumnName("target_language").HasMaxLength(8);
            e.HasOne<Language>().WithMany().HasForeignKey(c => c.TargetLanguage).OnDelete(DeleteBehavior.Restrict);
            e.Property(c => c.CefrLevel).HasColumnName("cefr_level").HasMaxLength(2);
            e.Property(c => c.Tag).HasColumnName("tag").HasMaxLength(8);
            e.Property(c => c.Color).HasColumnName("color").HasMaxLength(16);
            e.Property(c => c.Title).HasColumnName("title").HasMaxLength(64);
            e.HasMany(c => c.Zones).WithOne().HasForeignKey(z => z.CourseId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Zone>(e =>
        {
            e.ToTable("zones");
            e.HasKey(z => z.Id);
            e.Property(z => z.Id).HasColumnName("id").HasMaxLength(64);
            e.Property(z => z.CourseId).HasColumnName("course_id").HasMaxLength(64);
            e.Property(z => z.Ordinal).HasColumnName("ordinal");
            e.Property(z => z.Title).HasColumnName("title").HasMaxLength(100);
            e.HasIndex(z => new { z.CourseId, z.Ordinal }).IsUnique();
            e.HasMany(z => z.Stations).WithOne().HasForeignKey(s => s.ZoneId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Station>(e =>
        {
            e.ToTable("stations");
            e.HasKey(s => s.Id);
            e.Property(s => s.Id).HasColumnName("id").HasMaxLength(100);
            e.Property(s => s.ZoneId).HasColumnName("zone_id").HasMaxLength(64);
            e.Property(s => s.Ordinal).HasColumnName("ordinal");
            e.Property(s => s.Kind).HasColumnName("kind").HasMaxLength(16);
            e.Property(s => s.Title).HasColumnName("title").HasMaxLength(100);
            e.Property(s => s.Subtitle).HasColumnName("subtitle").HasJson();
            e.Property(s => s.Description).HasColumnName("description").HasJson();
            e.Property(s => s.Minutes).HasColumnName("minutes");
            e.Property(s => s.Xp).HasColumnName("xp");
            e.Property(s => s.PassMark).HasColumnName("pass_mark").HasPrecision(3, 2);
            e.Property(s => s.Drill).HasColumnName("drill").HasMaxLength(16);
            e.Ignore(s => s.IsExam);
            e.HasIndex(s => new { s.ZoneId, s.Ordinal }).IsUnique();
            e.HasMany(s => s.Words).WithOne().HasForeignKey(w => w.StationId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(s => s.Exercises).WithOne().HasForeignKey(x => x.StationId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Word>(e =>
        {
            e.ToTable("words");
            e.HasKey(w => w.Id);
            e.Property(w => w.Id).HasColumnName("id").HasMaxLength(100);
            e.Property(w => w.Language).HasColumnName("language").HasMaxLength(8);
            e.HasOne<Language>().WithMany().HasForeignKey(w => w.Language).OnDelete(DeleteBehavior.Restrict);
            e.Property(w => w.Lemma).HasColumnName("lemma").HasMaxLength(100);
            e.Property(w => w.Article).HasColumnName("article").HasMaxLength(3);
            e.Property(w => w.PartOfSpeech).HasColumnName("part_of_speech").HasMaxLength(16);
            e.Property(w => w.Ipa).HasColumnName("ipa").HasMaxLength(100);
            e.Property(w => w.AudioUrl).HasColumnName("audio_url").HasMaxLength(500);
            e.Property(w => w.Forms).HasColumnName("forms").HasJson();
            e.HasIndex(w => w.Language);
            e.HasMany(w => w.Translations).WithOne().HasForeignKey(t => t.WordId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(w => w.Examples).WithOne().HasForeignKey(x => x.WordId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<WordTranslation>(e =>
        {
            e.ToTable("word_translations");
            e.HasKey(t => new { t.WordId, t.UiLanguage });
            e.Property(t => t.WordId).HasColumnName("word_id").HasMaxLength(100);
            e.Property(t => t.UiLanguage).HasColumnName("ui_language").HasMaxLength(8);
            e.Property(t => t.Text).HasColumnName("text").HasMaxLength(200);
        });

        modelBuilder.Entity<WordExample>(e =>
        {
            e.ToTable("word_examples");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id").UseIdentityAlwaysColumn();
            e.Property(x => x.WordId).HasColumnName("word_id").HasMaxLength(100);
            e.Property(x => x.Ordinal).HasColumnName("ordinal");
            e.Property(x => x.Text).HasColumnName("text").HasMaxLength(300);
            e.Property(x => x.Translations).HasColumnName("translations").HasJson();
            e.HasIndex(x => new { x.WordId, x.Ordinal }).IsUnique();
        });

        modelBuilder.Entity<StationWord>(e =>
        {
            e.ToTable("station_words");
            e.HasKey(sw => new { sw.StationId, sw.WordId });
            e.Property(sw => sw.StationId).HasColumnName("station_id").HasMaxLength(100);
            e.Property(sw => sw.WordId).HasColumnName("word_id").HasMaxLength(100);
            e.Property(sw => sw.Ordinal).HasColumnName("ordinal");
            e.HasOne(sw => sw.Word).WithMany().HasForeignKey(sw => sw.WordId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Exercise>(e =>
        {
            e.ToTable("exercises");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id").HasMaxLength(100);
            e.Property(x => x.StationId).HasColumnName("station_id").HasMaxLength(100);
            e.Property(x => x.Ordinal).HasColumnName("ordinal");
            e.Property(x => x.Kind).HasColumnName("kind").HasMaxLength(16);
            e.Property(x => x.Skill).HasColumnName("skill").HasMaxLength(16);
            e.Property(x => x.Prompt).HasColumnName("prompt").HasJson();
            e.Property(x => x.Options).HasColumnName("options").HasJson();
            e.Property(x => x.Answer).HasColumnName("answer").HasJson();
            e.Property(x => x.Note).HasColumnName("note").HasJson();
            e.HasIndex(x => new { x.StationId, x.Ordinal }).IsUnique();
        });

        modelBuilder.Entity<WordOfDay>(e =>
        {
            e.ToTable("word_of_day");
            e.HasKey(w => new { w.Date, w.Language });
            e.Property(w => w.Date).HasColumnName("date");
            e.Property(w => w.Language).HasColumnName("language").HasMaxLength(8);
            e.Property(w => w.WordId).HasColumnName("word_id").HasMaxLength(100);
            e.HasOne<Word>().WithMany().HasForeignKey(w => w.WordId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}

internal static class JsonColumns
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>Stores the value as jsonb, (de)serialized with System.Text.Json; compared by its JSON.</summary>
    public static PropertyBuilder<T> HasJson<T>(this PropertyBuilder<T> property) =>
        property.HasColumnType("jsonb").HasConversion(
            v => JsonSerializer.Serialize(v, Options),
            s => JsonSerializer.Deserialize<T>(s, Options)!,
            new ValueComparer<T>(
                (a, b) => JsonSerializer.Serialize(a, Options) == JsonSerializer.Serialize(b, Options),
                v => JsonSerializer.Serialize(v, Options).GetHashCode(StringComparison.Ordinal),
                v => JsonSerializer.Deserialize<T>(JsonSerializer.Serialize(v, Options), Options)!));
}

/// <summary>Lets <c>dotnet ef</c> build the model without Aspire's connection string (migrations don't connect).</summary>
internal sealed class CatalogDbDesignTimeFactory : IDesignTimeDbContextFactory<CatalogDb>
{
    public CatalogDb CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<CatalogDb>().UseNpgsql("Host=localhost;Database=catalog").Options);
}
