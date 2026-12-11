using System.Text.Json;
using Glossodos.Messaging;
using Learner.Events.Practice;

namespace Glossodos.Learner.Tests;

public sealed class PlacementContractTests
{
    [Fact]
    public void ThePlacementEventReadsFromItsSchemaExample()
    {
        var path = Path.Combine(AppContext.BaseDirectory, "../../../../../contracts/events/practice/placement-finished.v1.json");
        using var schema = JsonDocument.Parse(File.ReadAllText(path));
        var required = schema.RootElement.GetProperty("required").EnumerateArray().Select(r => r.GetString()!).ToList();

        // Every required field of the schema has a property on the record, under the same JSON name.
        var json = JsonSerializer.SerializeToElement(
            new PlacementFinished(Guid.NewGuid(), Guid.NewGuid(), "de-a1", "de-a1-zone-3", 3, 2,
                new Dictionary<string, double> { ["de-a1-zone-1"] = 1.0 }, 7, 12),
            EventEnvelope.JsonOptions);
        var names = json.EnumerateObject().Select(p => p.Name).ToHashSet();
        Assert.All(required, r => Assert.Contains(r, names));
        Assert.Equal(required.ToHashSet(), names);
        Assert.Equal("practice.placement-finished", PlacementFinished.EventType);
    }
}
