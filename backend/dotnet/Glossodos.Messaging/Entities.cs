using Microsoft.EntityFrameworkCore;

namespace Glossodos.Messaging;

/// <summary>An event waiting to be published (written in the same transaction as the state change).</summary>
public sealed class OutboxMessage
{
    public Guid Id { get; set; }
    public required string Subject { get; set; }
    public required string Type { get; set; }
    public int Version { get; set; }
    /// <summary>The serialized <see cref="EventEnvelope"/>.</summary>
    public required string Payload { get; set; }
    public string? Traceparent { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public int Attempts { get; set; }
    public string? LastError { get; set; }
}

/// <summary>An event this service has already handled (makes redelivery harmless).</summary>
public sealed class InboxMessage
{
    public Guid EventId { get; set; }
    public required string Type { get; set; }
    public DateTimeOffset ProcessedAt { get; set; }
}

public static class MessagingModelBuilderExtensions
{
    /// <summary>Maps the outbox and inbox tables (same schema as the Rust services).</summary>
    public static ModelBuilder ApplyMessaging(this ModelBuilder modelBuilder)
    {
        ArgumentNullException.ThrowIfNull(modelBuilder);

        modelBuilder.Entity<OutboxMessage>(e =>
        {
            e.ToTable("outbox_messages");
            e.HasKey(m => m.Id);
            e.Property(m => m.Id).HasColumnName("id");
            e.Property(m => m.Subject).HasColumnName("subject");
            e.Property(m => m.Type).HasColumnName("type");
            e.Property(m => m.Version).HasColumnName("version");
            e.Property(m => m.Payload).HasColumnName("payload").HasColumnType("jsonb");
            e.Property(m => m.Traceparent).HasColumnName("traceparent");
            e.Property(m => m.CreatedAt).HasColumnName("created_at");
            e.Property(m => m.SentAt).HasColumnName("sent_at");
            e.Property(m => m.Attempts).HasColumnName("attempts");
            e.Property(m => m.LastError).HasColumnName("last_error");
            e.HasIndex(m => m.CreatedAt).HasFilter("sent_at IS NULL").HasDatabaseName("ix_outbox_messages_unsent");
        });

        modelBuilder.Entity<InboxMessage>(e =>
        {
            e.ToTable("inbox_messages");
            e.HasKey(m => m.EventId);
            e.Property(m => m.EventId).HasColumnName("event_id");
            e.Property(m => m.Type).HasColumnName("type");
            e.Property(m => m.ProcessedAt).HasColumnName("processed_at");
        });

        return modelBuilder;
    }
}
