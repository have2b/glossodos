using System.Net.Http.Json;
using System.Net.Mail;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace Glossodos.Identity.Email;

public sealed record OutgoingMail(string To, string ToName, string Subject, string Html, string Text);

public interface IMailSender
{
    Task SendAsync(OutgoingMail mail, CancellationToken ct);
}

/// <summary>The <c>Email</c> configuration section.</summary>
public sealed class EmailOptions
{
    /// <summary><c>smtp</c> (Mailpit in development), <c>brevo</c> (production) or <c>log</c> (send nothing).</summary>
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

/// <summary>Plain SMTP without authentication: the Mailpit container in development.</summary>
internal sealed class SmtpMailSender(IOptions<EmailOptions> options) : IMailSender
{
    public async Task SendAsync(OutgoingMail mail, CancellationToken ct)
    {
        var settings = options.Value;
        using var client = new SmtpClient(settings.Smtp.Host, settings.Smtp.Port);
        using var message = new MailMessage(new MailAddress(settings.From, settings.FromName), new MailAddress(mail.To, mail.ToName))
        {
            Subject = mail.Subject,
            Body = mail.Text,
        };
        message.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(mail.Html, null, "text/html"));
        await client.SendMailAsync(message, ct);
    }
}

/// <summary>
/// Brevo's transactional email API over HTTPS (Render's free plan can't send over SMTP).
/// See https://developers.brevo.com/reference/sendtransacemail.
/// </summary>
internal sealed class BrevoMailSender(HttpClient http, IOptions<EmailOptions> options) : IMailSender
{
    public async Task SendAsync(OutgoingMail mail, CancellationToken ct)
    {
        var settings = options.Value;
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.brevo.com/v3/smtp/email")
        {
            Content = JsonContent.Create(new BrevoRequest(
                new BrevoAddress(settings.From, settings.FromName),
                [new BrevoAddress(mail.To, mail.ToName)],
                mail.Subject,
                mail.Html,
                mail.Text)),
        };
        request.Headers.Add("api-key", settings.Brevo.ApiKey);
        using var response = await http.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(ct);
            throw new HttpRequestException(BrevoFailure((int)response.StatusCode, body));
        }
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
        [property: JsonPropertyName("textContent")] string Text);
}

/// <summary>Sends nothing: for environments without an email provider. Never logs the content (it holds tokens).</summary>
internal sealed partial class LogMailSender(ILogger<LogMailSender> logger) : IMailSender
{
    public Task SendAsync(OutgoingMail mail, CancellationToken ct)
    {
        LogSkipped(mail.Subject);
        return Task.CompletedTask;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "No email provider configured; not sending \"{Subject}\"")]
    private partial void LogSkipped(string subject);
}

public static class MailServiceCollectionExtensions
{
    public static IServiceCollection AddMail(this IServiceCollection services, IConfiguration configuration)
    {
        var section = configuration.GetSection("Email");
        services.Configure<EmailOptions>(section);
        switch (section["Provider"]?.ToLowerInvariant())
        {
            case "smtp":
                services.AddSingleton<IMailSender, SmtpMailSender>();
                break;
            case "brevo":
                services.AddHttpClient<IMailSender, BrevoMailSender>();
                break;
            default:
                services.AddSingleton<IMailSender, LogMailSender>();
                break;
        }

        return services;
    }
}
