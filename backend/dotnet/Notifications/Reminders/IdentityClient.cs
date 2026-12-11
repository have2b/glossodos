using System.Net;
using System.Net.Http.Json;

namespace Notifications.Reminders;

/// <summary>Asks identity for a learner's email and name (<c>/internal/users/{id}/contact</c>), only when scheduling.</summary>
public class IdentityClient(HttpClient http)
{
    /// <summary>Null when identity doesn't know the user (deleted).</summary>
    public virtual async Task<Recipient?> ContactAsync(Guid userId, CancellationToken ct)
    {
        using var response = await http.GetAsync($"/internal/users/{userId}/contact", ct);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }

        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<Recipient>(ct);
    }
}
