namespace Learner.Lines;

/// <summary>A station on a line, as catalog's outline lists it (line order, numbered from 1).</summary>
public sealed record OutlineStop(string Id, string ZoneId, int ZoneNumber, string Kind, int Number)
{
    public bool IsExam => Kind == "exam";
}

public sealed record CourseOutline(string CourseId, IReadOnlyList<OutlineStop> Stations);

public static class StationState
{
    public const string Done = "done";
    public const string Now = "now";
    public const string Locked = "locked";
}

public sealed record StationStateItem(string Id, string State);

/// <summary>The line summary: stations and interchanges done, and stops left to the next CEFR level.</summary>
public sealed record LineSummary(int StationsDone, int Stations, int InterchangesPassed, int Interchanges, int StopsToNextLevel);

/// <summary>Where a finished station takes the learner: to <paramref name="NextStationId"/>, to the end of the line, or nowhere.</summary>
public sealed record LineMove(string? NextStationId, bool CompletesLine)
{
    public static readonly LineMove Stay = new(null, false);

    public bool Moves => NextStationId is not null || CompletesLine;
}

public sealed record LineStates(string? CurrentStationId, IReadOnlyList<StationStateItem> Stations, LineSummary Summary);

public static class StationStates
{
    /// <summary>
    /// Stations before the current one are done, it is "now", later ones are locked. A completed line has every
    /// station done and none "now". If the current station is no longer on the line (content changed), the
    /// learner is put back at its first station.
    /// </summary>
    public static LineStates Compute(CourseOutline outline, string currentStationId, bool completed)
    {
        var stops = outline.Stations;
        var index = completed ? stops.Count : Math.Max(0, IndexOf(stops, currentStationId));
        var states = stops.Select((s, i) => new StationStateItem(
            s.Id,
            i < index ? StationState.Done : i == index ? StationState.Now : StationState.Locked)).ToList();

        var done = Math.Min(index, stops.Count);
        var summary = new LineSummary(
            done,
            stops.Count,
            stops.Take(done).Count(s => s.IsExam),
            stops.Count(s => s.IsExam),
            stops.Count - done);
        return new LineStates(completed || stops.Count == 0 ? null : stops[index].Id, states, summary);
    }

    /// <summary>A learner may start a station that is done (practise again) or "now"; never a locked one.</summary>
    public static StationAccess Access(CourseOutline outline, string currentStationId, bool completed, string stationId)
    {
        var state = Compute(outline, currentStationId, completed).Stations.FirstOrDefault(s => s.Id == stationId)?.State;
        return state switch
        {
            null => new StationAccess(false, AccessReason.NotOnLine),
            StationState.Locked => new StationAccess(false, AccessReason.Locked),
            _ => new StationAccess(true, state),
        };
    }

    /// <summary>
    /// Where a placement test into <paramref name="zoneId"/> puts the learner: that zone's first station, when it is
    /// further along than <paramref name="currentStationId"/>. Null when it would move them back (or nowhere), or the
    /// zone isn't on the line.
    /// </summary>
    public static string? AfterPlacement(CourseOutline outline, string currentStationId, string zoneId)
    {
        var start = outline.Stations.Select((s, i) => (s, i)).FirstOrDefault(x => x.s.ZoneId == zoneId);
        if (start.s is null)
        {
            return null;
        }

        return start.i > Math.Max(0, IndexOf(outline.Stations, currentStationId)) ? start.s.Id : null;
    }

    /// <summary>The stop after <paramref name="stationId"/>, or null at the end of the line (or off it).</summary>
    public static string? Next(CourseOutline outline, string stationId)
    {
        var i = IndexOf(outline.Stations, stationId);
        return i >= 0 && i + 1 < outline.Stations.Count ? outline.Stations[i + 1].Id : null;
    }

    /// <summary>
    /// What finishing <paramref name="stationId"/> does to the learner's position. Only finishing the "now" station
    /// moves them: a lesson always, an interchange only when <paramref name="passed"/>. Practising a done station
    /// again changes nothing. Past the last station the line is completed.
    /// </summary>
    public static LineMove AfterFinishing(CourseOutline outline, string currentStationId, bool completed, string stationId, bool passed)
    {
        if (completed || !passed || currentStationId != stationId || IndexOf(outline.Stations, stationId) < 0)
        {
            return LineMove.Stay;
        }

        return Next(outline, stationId) is { } next ? new LineMove(next, false) : new LineMove(null, true);
    }

    private static int IndexOf(IReadOnlyList<OutlineStop> stops, string id)
    {
        for (var i = 0; i < stops.Count; i++)
        {
            if (stops[i].Id == id)
            {
                return i;
            }
        }

        return -1;
    }
}

public static class AccessReason
{
    public const string Locked = "locked";
    public const string NotEnrolled = "not-enrolled";
    public const string NotOnLine = "not-on-line";
    public const string UnknownStation = "unknown-station";
}

/// <summary><paramref name="Reason"/> is the station's state when allowed (<c>done</c>, <c>now</c>), else an <see cref="AccessReason"/>.</summary>
public sealed record StationAccess(bool Allowed, string Reason);
