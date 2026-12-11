namespace Notifications.Reminders;

/// <summary>A reminder email's text.</summary>
public sealed record ReminderText(string Subject, string Html, string Text);

/// <summary>The reminder email in the learner's UI language (en, vi, de), with a link into the app.</summary>
public static class ReminderMail
{
    public static ReminderText Compose(string language, string name, string appOrigin)
    {
        var lang = language is "vi" or "de" ? language : "en";
        var practice = $"{appOrigin.TrimEnd('/')}/{lang}/practice";
        var profile = $"{appOrigin.TrimEnd('/')}/{lang}/profile";
        var (subject, greeting, body, cta, footer) = lang switch
        {
            "vi" => (
                "Chuyến tàu hôm nay đang chờ bạn",
                $"Chào {name},",
                "Bao đang giữ chỗ cho bạn ở ga tiếp theo. Chỉ vài phút luyện tập là giữ được chuỗi ngày học.",
                "Lên tàu",
                "Bạn nhận email này vì đã bật nhắc nhở. Tắt trong Hồ sơ."),
            "de" => (
                "Dein Zug für heute wartet",
                $"Hallo {name},",
                "Bao hält dir an der nächsten Station einen Platz frei. Ein paar Minuten Üben halten deine Serie am Laufen.",
                "Einsteigen",
                "Du bekommst diese E-Mail, weil du Erinnerungen eingeschaltet hast. Ausschalten im Profil."),
            _ => (
                "Today's train is waiting",
                $"Hi {name},",
                "Bao is saving you a seat at your next station. A few minutes of practice keeps your streak going.",
                "All aboard",
                "You get this email because you turned reminders on. Turn them off in Profile."),
        };

        var safeName = System.Net.WebUtility.HtmlEncode(greeting);
        var html = $"""
            <p>{safeName}</p>
            <p>{body}</p>
            <p><a href="{practice}" style="display:inline-block;padding:10px 16px;background:#3b5de8;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">{cta}</a></p>
            <p style="color:#777;font-size:12px"><a href="{profile}" style="color:#777">{footer}</a></p>
            """;
        var text = $"{greeting}\n\n{body}\n\n{cta}: {practice}\n\n{footer} {profile}\n";
        return new ReminderText(subject, html, text);
    }
}
