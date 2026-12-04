namespace TicketTracker.Api.Domain;

public enum TicketStatus
{
    Open,
    InProgress,
    Closed,
}

public enum TicketPriority
{
    Low,
    Medium,
    High,
}

/// <summary>
/// Single source of truth for the wire/database spelling of the enums
/// (<c>open</c>, <c>in_progress</c>, <c>closed</c>, <c>low</c>, <c>medium</c>, <c>high</c>).
/// Used by the EF Core value converters and by query-string parsing.
/// </summary>
public static class TicketEnumValues
{
    public static readonly IReadOnlyList<string> StatusValues = ["open", "in_progress", "closed"];
    public static readonly IReadOnlyList<string> PriorityValues = ["low", "medium", "high"];

    public static string ToValue(this TicketStatus status) => status switch
    {
        TicketStatus.Open => "open",
        TicketStatus.InProgress => "in_progress",
        TicketStatus.Closed => "closed",
        _ => throw new ArgumentOutOfRangeException(nameof(status), status, "Unknown ticket status."),
    };

    public static string ToValue(this TicketPriority priority) => priority switch
    {
        TicketPriority.Low => "low",
        TicketPriority.Medium => "medium",
        TicketPriority.High => "high",
        _ => throw new ArgumentOutOfRangeException(nameof(priority), priority, "Unknown ticket priority."),
    };

    public static bool TryParseStatus(string? value, out TicketStatus status)
    {
        switch (value)
        {
            case "open": status = TicketStatus.Open; return true;
            case "in_progress": status = TicketStatus.InProgress; return true;
            case "closed": status = TicketStatus.Closed; return true;
            default: status = default; return false;
        }
    }

    public static bool TryParsePriority(string? value, out TicketPriority priority)
    {
        switch (value)
        {
            case "low": priority = TicketPriority.Low; return true;
            case "medium": priority = TicketPriority.Medium; return true;
            case "high": priority = TicketPriority.High; return true;
            default: priority = default; return false;
        }
    }

    public static TicketStatus ParseStatus(string value) =>
        TryParseStatus(value, out var status)
            ? status
            : throw new FormatException($"'{value}' is not a valid ticket status.");

    public static TicketPriority ParsePriority(string value) =>
        TryParsePriority(value, out var priority)
            ? priority
            : throw new FormatException($"'{value}' is not a valid ticket priority.");
}
