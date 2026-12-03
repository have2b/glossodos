using System.Net;

namespace Glossodos.Identity.Email;

/// <summary>The password reset email, in the user's UI language (vi / en / de, falling back to en).</summary>
public static class ResetPasswordMail
{
    private sealed record Texts(string Subject, string Greeting, string Body, string Button, string Ignore);

    private static readonly Dictionary<string, Texts> ByLanguage = new(StringComparer.OrdinalIgnoreCase)
    {
        ["en"] = new(
            "Reset your Glossodos password",
            "Hi {0},",
            "Someone asked to reset the password of your Glossodos account. The link works for one hour.",
            "Choose a new password",
            "If it wasn’t you, ignore this email; your password stays the same."),
        ["vi"] = new(
            "Đặt lại mật khẩu Glossodos",
            "Chào {0},",
            "Có người đã yêu cầu đặt lại mật khẩu cho tài khoản Glossodos của bạn. Liên kết có hiệu lực trong một giờ.",
            "Chọn mật khẩu mới",
            "Nếu không phải bạn, hãy bỏ qua email này; mật khẩu của bạn vẫn giữ nguyên."),
        ["de"] = new(
            "Glossodos-Passwort zurücksetzen",
            "Hallo {0},",
            "Jemand möchte das Passwort deines Glossodos-Kontos zurücksetzen. Der Link ist eine Stunde lang gültig.",
            "Neues Passwort wählen",
            "Wenn du das nicht warst, ignoriere diese E-Mail; dein Passwort bleibt unverändert."),
    };

    public static OutgoingMail Create(string to, string name, string language, string link)
    {
        var t = ByLanguage.GetValueOrDefault(language) ?? ByLanguage["en"];
        var greeting = string.Format(System.Globalization.CultureInfo.InvariantCulture, t.Greeting, name);
        var html = $"""
            <p>{WebUtility.HtmlEncode(greeting)}</p>
            <p>{WebUtility.HtmlEncode(t.Body)}</p>
            <p><a href="{WebUtility.HtmlEncode(link)}">{WebUtility.HtmlEncode(t.Button)}</a></p>
            <p>{WebUtility.HtmlEncode(t.Ignore)}</p>
            """;
        var text = $"{greeting}\n\n{t.Body}\n\n{t.Button}: {link}\n\n{t.Ignore}\n";
        return new OutgoingMail(to, name, t.Subject, html, text);
    }
}
