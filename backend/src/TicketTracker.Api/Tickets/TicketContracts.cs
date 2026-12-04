using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using TicketTracker.Api.Domain;

namespace TicketTracker.Api.Tickets;

// ----------------------------------------------------------------------------------------------
// Requests. JSON uses snake_case (configured globally), e.g. { "title": "...", "priority": "high" }.
// Validation attributes run automatically because the controller has [ApiController]; failures
// become a 400 response with a ValidationProblemDetails body.
// ----------------------------------------------------------------------------------------------

public sealed class CreateTicketRequest
{
    /// <summary>Short summary of the problem (1–120 characters).</summary>
    [Required(ErrorMessage = "Title is required.")]
    [MaxLength(Ticket.TitleMaxLength, ErrorMessage = "Title must be at most 120 characters.")]
    public string Title { get; set; } = string.Empty;

    /// <summary>Optional details (up to 2000 characters).</summary>
    [MaxLength(Ticket.DescriptionMaxLength, ErrorMessage = "Description must be at most 2000 characters.")]
    public string? Description { get; set; }

    /// <summary>Defaults to <c>open</c>.</summary>
    public TicketStatus Status { get; set; } = TicketStatus.Open;

    /// <summary>Defaults to <c>medium</c>.</summary>
    public TicketPriority Priority { get; set; } = TicketPriority.Medium;
}

/// <summary>Full replacement of a ticket's editable fields (PUT semantics).</summary>
public sealed class UpdateTicketRequest
{
    [Required(ErrorMessage = "Title is required.")]
    [MaxLength(Ticket.TitleMaxLength, ErrorMessage = "Title must be at most 120 characters.")]
    public string Title { get; set; } = string.Empty;

    [MaxLength(Ticket.DescriptionMaxLength, ErrorMessage = "Description must be at most 2000 characters.")]
    public string? Description { get; set; }

    [Required(ErrorMessage = "Status is required.")]
    public TicketStatus? Status { get; set; }

    [Required(ErrorMessage = "Priority is required.")]
    public TicketPriority? Priority { get; set; }

    /// <summary>The <c>version</c> value from the last read; protects against lost updates.</summary>
    [Required(ErrorMessage = "Version is required.")]
    public string Version { get; set; } = string.Empty;
}

public sealed class UpdateTicketStatusRequest
{
    [Required(ErrorMessage = "Status is required.")]
    public TicketStatus? Status { get; set; }

    /// <summary>The <c>version</c> value from the last read; protects against lost updates.</summary>
    [Required(ErrorMessage = "Version is required.")]
    public string Version { get; set; } = string.Empty;
}

/// <summary>Query-string parameters for <c>GET /api/tickets</c>.</summary>
public sealed class ListTicketsQuery
{
    /// <summary>Filter by status: <c>open</c>, <c>in_progress</c> or <c>closed</c>.</summary>
    [FromQuery(Name = "status")]
    public string? Status { get; set; }

    /// <summary>Filter by priority: <c>low</c>, <c>medium</c> or <c>high</c>.</summary>
    [FromQuery(Name = "priority")]
    public string? Priority { get; set; }

    /// <summary>Case-insensitive search within the title.</summary>
    [FromQuery(Name = "search")]
    [MaxLength(100, ErrorMessage = "Search must be at most 100 characters.")]
    public string? Search { get; set; }

    /// <summary>1-based page number.</summary>
    [FromQuery(Name = "page")]
    [Range(1, 100_000, ErrorMessage = "Page must be between 1 and 100000.")]
    public int Page { get; set; } = 1;

    /// <summary>Items per page (1–100).</summary>
    [FromQuery(Name = "page_size")]
    [Range(1, 100, ErrorMessage = "Page size must be between 1 and 100.")]
    public int PageSize { get; set; } = 10;
}

// ----------------------------------------------------------------------------------------------
// Responses. Entities are never returned directly, so internal fields cannot leak and the API
// shape can evolve independently of the database.
// ----------------------------------------------------------------------------------------------

public sealed record TicketResponse(
    int Id,
    string Title,
    string? Description,
    TicketStatus Status,
    TicketPriority Priority,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    string Version);

public sealed record PagedResponse<T>(
    IReadOnlyList<T> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages);

public sealed record TicketSummaryResponse(int Total, StatusCounts ByStatus, PriorityCounts ByPriority);

public sealed record StatusCounts(int Open, int InProgress, int Closed);

public sealed record PriorityCounts(int Low, int Medium, int High);
