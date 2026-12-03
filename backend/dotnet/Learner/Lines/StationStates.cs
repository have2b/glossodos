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
