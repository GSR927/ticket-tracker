namespace TicketTracker.Api.Domain;

/// <summary>A support ticket raised by (or on behalf of) a customer.</summary>
public sealed class Ticket
{
    public const int TitleMaxLength = 120;
    public const int DescriptionMaxLength = 2000;

    public int Id { get; set; }

    public required string Title { get; set; }

    public string? Description { get; set; }

    public TicketStatus Status { get; set; } = TicketStatus.Open;

    public TicketPriority Priority { get; set; } = TicketPriority.Medium;

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    /// <summary>
    /// SQL Server <c>rowversion</c>. The database changes it on every update, and EF Core uses it
    /// as an optimistic-concurrency token so two agents cannot silently overwrite each other.
    /// </summary>
    public byte[] RowVersion { get; set; } = null!;
}
