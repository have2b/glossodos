using System.Security.Claims;
using Glossodos.Identity.Account;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Glossodos.Identity.Tests;

public sealed class SignInRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 11, 10, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(true, 0, false)] // the password is the only way in
    [InlineData(true, 1, true)]
    [InlineData(false, 0, false)] // nothing to remove
    public void APasswordGoesOnlyIfAPasskeyIsLeft(bool hasPassword, int passkeys, bool allowed) =>
        Assert.Equal(allowed, SignInRules.CanRemovePassword(hasPassword, passkeys));

    [Theory]
    [InlineData(false, 1, false)] // the last passkey and no password
    [InlineData(false, 2, true)]
    [InlineData(true, 1, true)]
    [InlineData(true, 0, false)] // no passkey to remove
    public void APasskeyGoesOnlyIfAnotherMethodIsLeft(bool hasPassword, int passkeys, bool allowed) =>
        Assert.Equal(allowed, SignInRules.CanRemovePasskey(hasPassword, passkeys));

    [Theory]
    [InlineData(0, true)]
    [InlineData(299, true)]
    [InlineData(300, true)]
    [InlineData(301, false)]
    [InlineData(3600, false)]
    public void ASignInIsRecentForFiveMinutes(int secondsAgo, bool recent) =>
        Assert.Equal(recent, SignInRules.SignedInRecently(SignedInAt(Now.AddSeconds(-secondsAgo)), Now));

    [Fact]
    public void WithoutAuthTimeASessionIsNotRecent() =>
        Assert.False(SignInRules.SignedInRecently(new ClaimsPrincipal(new ClaimsIdentity([new Claim(Claims.Subject, "u")], "test")), Now));

    [Fact]
    public void AnAuthTimeFarInTheFutureIsNotTrusted() =>
        Assert.False(SignInRules.SignedInRecently(SignedInAt(Now.AddHours(1)), Now));

    private static ClaimsPrincipal SignedInAt(DateTimeOffset at) =>
        new(new ClaimsIdentity([new Claim(Claims.AuthenticationTime, at.ToUnixTimeSeconds().ToString())], "test"));
}
