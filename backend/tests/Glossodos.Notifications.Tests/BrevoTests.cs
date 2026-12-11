using Notifications.Reminders;

namespace Glossodos.Notifications.Tests;

public sealed class BrevoTests
{
    [Theory]
    [InlineData(400, """{"code":"invalid_parameter","message":"linh@example.com is not valid"}""", "Brevo answered 400 (invalid_parameter)")]
    [InlineData(401, """{"message":"Key not found"}""", "Brevo answered 401")]
    [InlineData(502, "<html>Bad gateway</html>", "Brevo answered 502")]
    [InlineData(500, "", "Brevo answered 500")]
    public void AFailureKeepsTheCodeButNotTheMessage(int status, string body, string expected)
    {
        var failure = BrevoReminderSender.BrevoFailure(status, body);

        Assert.Equal(expected, failure);
        Assert.DoesNotContain("@", failure, StringComparison.Ordinal);
    }
}
