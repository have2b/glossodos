using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

namespace Glossodos.Identity;

/// <summary>
/// For anonymous endpoints (register, password reset, passkey options): identity is reachable on its own
/// URL, but these must only be called through the gateway, which rate-limits them and sends this header.
/// </summary>
internal sealed class GatewayOnly(IOptions<IdentitySettings> settings) : IEndpointFilter
{
    public const string Header = "X-Glossodos-Gateway";

    public ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var sent = context.HttpContext.Request.Headers[Header].ToString();
        var expected = settings.Value.GatewayClientSecret;
        var ok = sent.Length > 0 && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(sent), Encoding.UTF8.GetBytes(expected));
        return ok ? next(context) : ValueTask.FromResult<object?>(Results.StatusCode(StatusCodes.Status403Forbidden));
    }
}
