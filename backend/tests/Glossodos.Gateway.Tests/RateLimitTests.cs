using System.Net;
using System.Security.Claims;
using Gateway.Auth;
using Microsoft.AspNetCore.Http;

namespace Glossodos.Gateway.Tests;

public sealed class RateLimitTests
{
    private static DefaultHttpContext Request(string path, string? sub = null, string? forwardedFor = null)
    {
        var http = new DefaultHttpContext();
        http.Request.Path = path;
        http.Connection.RemoteIpAddress = IPAddress.Parse("10.0.0.9");
        if (forwardedFor is not null)
        {
            http.Request.Headers["X-Forwarded-For"] = forwardedFor;
        }

        if (sub is not null)
        {
            http.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", sub)], "cookie"));
        }

        return http;
    }

    [Fact]
    public void SignedInRequestsShareTheUsersBucketWhateverTheirIp()
    {
        Assert.Equal("user:u1", RateLimits.Partition(Request("/api/home", "u1", "1.2.3.4")));
        Assert.Equal("user:u1", RateLimits.Partition(Request("/api/review/queue", "u1", "5.6.7.8")));
    }

    [Fact]
    public void AnonymousRequestsUseTheClientIp()
    {
        Assert.Equal("ip:1.2.3.4", RateLimits.Partition(Request("/api/auth/login", forwardedFor: "1.2.3.4, 10.1.1.1")));
        Assert.Equal("ip:10.0.0.9", RateLimits.Partition(Request("/api/wake")));
        Assert.Equal("ip:10.0.0.9", RateLimits.Partition(Request("/api/wake", forwardedFor: "not-an-ip")));
    }

    [Theory]
    [InlineData("/health")]
    [InlineData("/alive")]
    [InlineData("/apis")]
    public void HealthChecksAreNotLimited(string path) =>
        Assert.Null(RateLimits.Partition(Request(path)));

    [Fact]
    public void UsersGetMoreRoomThanAnonymousClients()
    {
        Assert.True(RateLimits.PerUser.TokenLimit > RateLimits.PerIp.TokenLimit);
        Assert.True(RateLimits.PerUser.TokensPerPeriod > RateLimits.PerIp.TokensPerPeriod);
    }
}
