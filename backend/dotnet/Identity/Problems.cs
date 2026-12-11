namespace Glossodos.Identity;

/// <summary>
/// Machine-readable error codes. They travel as the <c>code</c> extension of problem details (the
/// Angular <c>ApiError.code</c>) and, from the token endpoint, as <c>error_description</c>.
/// </summary>
public static class ErrorCodes
{
    public const string InvalidCredentials = "invalid-credentials";
    public const string LockedOut = "locked-out";
    public const string NotAllowed = "not-allowed";
    public const string EmailTaken = "email-taken";
    public const string InvalidPasskey = "invalid-passkey";
    public const string PasskeyStateExpired = "passkey-state-expired";
    public const string InvalidResetToken = "invalid-reset-token";
    public const string SessionEnded = "session-ended";
    public const string ReauthRequired = "reauth-required";
    public const string LastMethod = "last-method";
    public const string NoPasskey = "no-passkey";
}

internal static class Problems
{
    public static IResult Status(int status, string code, string? detail = null) =>
        Results.Problem(statusCode: status, detail: detail, extensions: new Dictionary<string, object?> { ["code"] = code });

    public static IResult Validation(string field, IEnumerable<string> messages, string? code = null) =>
        Results.ValidationProblem(
            new Dictionary<string, string[]> { [field] = [.. messages] },
            extensions: code is null ? null : new Dictionary<string, object?> { ["code"] = code });
}
