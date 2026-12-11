using Learner.Lines;

namespace Glossodos.Learner.Tests;

public sealed class StationStatesTests
{
    // Two zones: three lessons and an exam, then two lessons and an exam.
    private static readonly CourseOutline Line = new("de-a1",
    [
        new("a", "z1", 1, "lesson", 1),
        new("b", "z1", 1, "lesson", 2),
        new("c", "z1", 1, "lesson", 3),
        new("exam-1", "z1", 1, "exam", 4),
        new("d", "z2", 2, "lesson", 5),
        new("e", "z2", 2, "lesson", 6),
        new("exam-2", "z2", 2, "exam", 7),
    ]);

    private static string States(LineStates line) => string.Join(" ", line.Stations.Select(s => s.State[0]));

    [Fact]
    public void ANewLearnerIsAtTheFirstStation()
    {
        var line = StationStates.Compute(Line, "a", completed: false);
        Assert.Equal("n l l l l l l", States(line));
        Assert.Equal("a", line.CurrentStationId);
        Assert.Equal(new LineSummary(0, 7, 0, 2, 7), line.Summary);
    }

    [Fact]
    public void StationsBeforeTheCurrentOneAreDoneAndExamsCountAsInterchanges()
    {
        var line = StationStates.Compute(Line, "e", completed: false);
        Assert.Equal("d d d d d n l", States(line));
        Assert.Equal(new LineSummary(5, 7, 1, 2, 2), line.Summary);
    }

    [Fact]
    public void TheLastStationCanBeNow()
    {
        var line = StationStates.Compute(Line, "exam-2", completed: false);
        Assert.Equal("d d d d d d n", States(line));
        Assert.Equal(new LineSummary(6, 7, 1, 2, 1), line.Summary);
    }

    [Fact]
    public void ACompletedLineIsAllDone()
    {
        var line = StationStates.Compute(Line, "exam-2", completed: true);
        Assert.Equal("d d d d d d d", States(line));
        Assert.Null(line.CurrentStationId);
        Assert.Equal(new LineSummary(7, 7, 2, 2, 0), line.Summary);
    }

    [Fact]
    public void AStationThatLeftTheLineRestartsAtTheFirst()
    {
        var line = StationStates.Compute(Line, "gone", completed: false);
        Assert.Equal("a", line.CurrentStationId);
        Assert.Equal(0, line.Summary.StationsDone);
    }

    [Theory]
    [InlineData("b", true, "done")]
    [InlineData("c", true, "now")]
    [InlineData("exam-1", false, AccessReason.Locked)]
    [InlineData("exam-2", false, AccessReason.Locked)]
    [InlineData("elsewhere", false, AccessReason.NotOnLine)]
    public void OnlyDoneAndNowStationsCanBeStarted(string station, bool allowed, string reason) =>
        Assert.Equal(new StationAccess(allowed, reason), StationStates.Access(Line, "c", completed: false, station));

    [Theory]
    [InlineData("a", "b")]
    [InlineData("c", "exam-1")] // a lesson leads to the interchange, never past it
    [InlineData("exam-2", null)]
    [InlineData("elsewhere", null)]
    public void NextIsTheFollowingStop(string station, string? next) =>
        Assert.Equal(next, StationStates.Next(Line, station));

    [Fact]
    public void FinishingTheNowLessonMovesOn() =>
        Assert.Equal(new LineMove("c", false), StationStates.AfterFinishing(Line, "b", completed: false, "b", passed: true));

    [Fact]
    public void PassingTheInterchangeOpensTheNextZone() =>
        Assert.Equal(new LineMove("d", false), StationStates.AfterFinishing(Line, "exam-1", completed: false, "exam-1", passed: true));

    [Fact]
    public void FailingTheInterchangeStays() =>
        Assert.Equal(LineMove.Stay, StationStates.AfterFinishing(Line, "exam-1", completed: false, "exam-1", passed: false));

    [Fact]
    public void PractisingADoneStationAgainStays() =>
        Assert.Equal(LineMove.Stay, StationStates.AfterFinishing(Line, "d", completed: false, "a", passed: true));

    [Fact]
    public void PassingTheLastInterchangeCompletesTheLine()
    {
        var move = StationStates.AfterFinishing(Line, "exam-2", completed: false, "exam-2", passed: true);
        Assert.Equal(new LineMove(null, true), move);
        Assert.True(move.Moves);
    }

    [Fact]
    public void ACompletedLineStaysCompleted() =>
        Assert.Equal(LineMove.Stay, StationStates.AfterFinishing(Line, "exam-2", completed: true, "exam-2", passed: true));

    [Theory]
    [InlineData("a", "z2", "d")]
    [InlineData("a", "z1", null)]
    [InlineData("d", "z2", null)]
    [InlineData("e", "z1", null)]
    [InlineData("a", "z9", null)]
    [InlineData("gone", "z2", "d")]
    public void APlacementOnlyMovesTheLearnerForward(string current, string zone, string? expected) =>
        Assert.Equal(expected, StationStates.AfterPlacement(Line, current, zone));
}
