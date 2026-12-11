using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Net.Mail;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace Notifications.Reminders;

/// <summary>Who a reminder goes to (from identity, never stored here).</summary>
public sealed record Recipient(string Email, string Name);

/// <summary>Hands reminders to an email provider to send later, and takes them back.</summary>
public interface IReminderSender
{
    /// <summary>Schedules <paramref name="text"/> for <paramref name="sendAt"/>. <paramref name="id"/> identifies it for <see cref="CancelAsync"/>.</summary>
    Task ScheduleAsync(Guid id, Recipient to, ReminderText text, DateTimeOffset sendAt, CancellationToken ct);

    /// <summary>Takes a scheduled reminder back. One that is unknown (never scheduled, or gone) is fine.</summary>
    Task CancelAsync(Guid id, CancellationToken ct);
}

/// <summary>The <c>Email</c> section, the same shape as identity's.</summary>
public sealed class EmailOptions
{
    /// <summary><c>brevo</c> (production), <c>smtp</c> (Mailpit in development) or <c>log</c> (send nothing).</summary>
    public string Provider { get; set; } = "log";

    public string From { get; set; } = "";

    public string FromName { get; set; } = "Glossodos";

    public SmtpSettings Smtp { get; set; } = new();

    public BrevoSettings Brevo { get; set; } = new();

    public sealed class SmtpSettings
    {
        public string Host { get; set; } = "localhost";

        public int Port { get; set; } = 1025;
    }

    public sealed class BrevoSettings
    {
        public string ApiKey { get; set; } = "";
    }
}

/// <summary>
/// Brevo's scheduled transactional emails: <c>scheduledAt</c> with our id as <c>batchId</c>, cancelled with
/// <c>DELETE /v3/smtp/email/{batchId}</c>. See https://developers.brevo.com/docs/schedule-batch-sendings.
/// </summary>
internal sealed class BrevoReminderSender(HttpClient http, IOptions<EmailOptions> options) : IReminderSender
{
    private const string Api = "https://api.brevo.com/v3/smtp/email";

    public async Task ScheduleAsync(Guid id, Recipient to, ReminderText text, DateTimeOffset sendAt, CancellationToken ct)
    {
        var settings = options.Value;
        using var request = new HttpRequestMessage(HttpMethod.Post, Api)
        {
            Content = JsonContent.Create(new BrevoRequest(
                new BrevoAddress(settings.From, settings.FromName),
                [new BrevoAddress(to.Email, to.Name)],
                text.Subject,
                text.Html,
                text.Text,
                sendAt.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture),
                id.ToString())),
        };
        await SendAsync(request, ct);
    }

    public async Task CancelAsync(Guid id, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"{Api}/{id}");
        await SendAsync(request, ct, allowNotFound: true);
    }

    private async Task SendAsync(HttpRequestMessage request, CancellationToken ct, bool allowNotFound = false)
    {
        request.Headers.Add("api-key", options.Value.Brevo.ApiKey);
        using var response = await http.SendAsync(request, ct);
        if (response.IsSuccessStatusCode || (allowNotFound && response.StatusCode == HttpStatusCode.NotFound))
        {
            return;
        }

        var body = await response.Content.ReadAsStringAsync(ct);
        throw new HttpRequestException(BrevoFailure((int)response.StatusCode, body), null, response.StatusCode);
    }

    /// <summary>
    /// What a failed Brevo call says in logs: the status and Brevo's error code, never the body's
    /// message, which can quote the recipient's address.
    /// </summary>
    public static string BrevoFailure(int status, string body)
    {
        try
        {
            using var json = System.Text.Json.JsonDocument.Parse(body);
            if (json.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object
                && json.RootElement.TryGetProperty("code", out var code)
                && code.ValueKind == System.Text.Json.JsonValueKind.String)
            {
                return $"Brevo answered {status} ({code.GetString()})";
            }
        }
        catch (System.Text.Json.JsonException)
        {
        }

        return $"Brevo answered {status}";
    }

    private sealed record BrevoAddress(string Email, string Name);

    private sealed record BrevoRequest(
        BrevoAddress Sender,
        BrevoAddress[] To,
        string Subject,
        [property: JsonPropertyName("htmlContent")] string Html,
        [property: JsonPropertyName("textContent")] string Text,
        string ScheduledAt,
        string BatchId);
}

/// <summary>
/// Development: SMTP (Mailpit) can't send later, so reminders wait here in memory and a background loop
/// sends the ones that are due. Lost on restart, which is fine locally.
/// </summary>
internal sealed partial class SmtpReminderSender(IOptions<EmailOptions> options, TimeProvider time, ILogger<SmtpReminderSender> logger)
    : BackgroundService, IReminderSender
{
    private readonly ConcurrentDictionary<Guid, (Recipient To, ReminderText Text, DateTimeOffset SendAt)> waiting = new();

    public Task ScheduleAsync(Guid id, Recipient to, ReminderText text, DateTimeOffset sendAt, CancellationToken ct)
    {
        waiting[id] = (to, text, sendAt);
        return Task.CompletedTask;
    }

    public Task CancelAsync(Guid id, CancellationToken ct)
    {
        waiting.TryRemove(id, out _);
        return Task.CompletedTask;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            foreach (var (id, item) in waiting.Where(w => w.Value.SendAt <= time.GetUtcNow()).ToList())
            {
                if (!waiting.TryRemove(id, out _))
                {
                    continue;
                }

                try
                {
                    var settings = options.Value;
                    using var client = new SmtpClient(settings.Smtp.Host, settings.Smtp.Port);
                    using var message = new MailMessage(new MailAddress(settings.From, settings.FromName), new MailAddress(item.To.Email, item.To.Name))
                    {
                        Subject = item.Text.Subject,
                        Body = item.Text.Text,
                    };
                    message.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(item.Text.Html, null, "text/html"));
                    await client.SendMailAsync(message, stoppingToken);
                }
                catch (Exception e) when (e is SmtpException or InvalidOperationException)
                {
                    LogSendFailed(e);
                }
            }

            await Task.Delay(TimeSpan.FromSeconds(5), time, stoppingToken);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Sending a due reminder over SMTP failed")]
    private partial void LogSendFailed(Exception e);
}

/// <summary>Sends nothing: for environments without an email provider.</summary>
internal sealed partial class LogReminderSender(ILogger<LogReminderSender> logger) : IReminderSender
{
    public Task ScheduleAsync(Guid id, Recipient to, ReminderText text, DateTimeOffset sendAt, CancellationToken ct)
    {
        LogSkipped(sendAt);
        return Task.CompletedTask;
    }

    public Task CancelAsync(Guid id, CancellationToken ct) => Task.CompletedTask;

    [LoggerMessage(Level = LogLevel.Information, Message = "No email provider configured; not scheduling a reminder for {SendAt}")]
    private partial void LogSkipped(DateTimeOffset sendAt);
}

public static class ReminderSenderExtensions
{
    public static IServiceCollection AddReminderSender(this IServiceCollection services, IConfiguration configuration)
    {
        var section = configuration.GetSection("Email");
        services.Configure<EmailOptions>(section);
        switch (section["Provider"]?.ToLowerInvariant())
        {
            case "brevo":
                services.AddHttpClient<IReminderSender, BrevoReminderSender>();
                break;
            case "smtp":
                services.AddSingleton<SmtpReminderSender>();
                services.AddSingleton<IReminderSender>(sp => sp.GetRequiredService<SmtpReminderSender>());
                services.AddHostedService(sp => sp.GetRequiredService<SmtpReminderSender>());
                break;
            default:
                services.AddSingleton<IReminderSender, LogReminderSender>();
                break;
        }

        return services;
    }
}
