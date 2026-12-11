using Gateway;
using Gateway.Lines;
using Microsoft.AspNetCore.Http;

namespace Glossodos.Gateway.Tests;

public sealed class LinesTests
{
    private static readonly CatalogMap Map = new(
        new CatalogCourse("de-a1", "Deutsch", "A1", "A2", "A1", "orange", "de"),
        [
            new CatalogZone("de-a1-zone-1", 1, "Erste Schritte",
            [
                new CatalogStation("de-a1-hallo", 1, "Hallo!", "Greetings", 5, 8, false),
                new CatalogStation("de-a1-pruefung-1", 2, "Prüfung 1", "Zone 1 test", 12, 0, true),
            ]),
        ]);

    private static readonly LearnerStates States = new(
        "de-a1", "active", "de-a1-pruefung-1",
        [new LearnerStationState("de-a1-hallo", "done"), new LearnerStationState("de-a1-pruefung-1", "now")],
        new LearnerSummary(1, 2, 0, 1, 1));

    [Fact]
    public void MergesTheMapWithTheLearnersStates()
    {
        var line = LineView.Merge("de-a1", Map, States);

        Assert.Empty(line.Missing);
        Assert.Equal("Deutsch", line.Course?.Name);
        Assert.Equal(new LineSummary(1, 2, 0, 1, 1, "A2", null), line.Summary);
        Assert.Equal(["done", "now"], line.Zones[0].Stations.Select(s => s.State));
        Assert.Equal("Greetings", line.Zones[0].Stations[0].Subtitle);
    }

    [Fact]
    public void TheSummaryCarriesTheTimeOnTheLine()
    {
        Assert.Equal(1800, LineView.Merge("de-a1", Map, States, 1800).Summary?.Seconds);

        var withoutProgress = LineView.Merge("de-a1", Map, States, null, progressMissing: true);
        Assert.Equal(["progress"], withoutProgress.Missing);
        Assert.Null(withoutProgress.Summary?.Seconds);
    }

    [Fact]
    public void WithoutLearnerTheMapComesWithoutStates()
    {
        var line = LineView.Merge("de-a1", Map, null);

        Assert.Equal(["learner"], line.Missing);
        Assert.Null(line.Summary);
        Assert.All(line.Zones.SelectMany(z => z.Stations), s => Assert.Null(s.State));
    }

    [Fact]
    public void WithoutCatalogThereIsNoMap()
    {
        var line = LineView.Merge("de-a1", null, States);

        Assert.Equal(["catalog"], line.Missing);
        Assert.Null(line.Course);
        Assert.Empty(line.Zones);
        Assert.Null(line.Summary?.NextLevel);
    }

    [Theory]
    [InlineData("/api/catalog/internal/stations/x/exercises", true)]
    [InlineData("/api/learner/internal", true)]
    [InlineData("/API/Learner/Internal/users", true)]
    [InlineData("/api/catalog//internal/zones/z/exercises", true)]
    [InlineData("/api/catalog/stations/internal", false)]
    [InlineData("/api/lines/de-a1", false)]
    [InlineData("/internal/stations/x", false)]
    public void BlocksInternalPaths(string path, bool blocked) => Assert.Equal(blocked, InternalPaths.IsInternal(new PathString(path)));
}
