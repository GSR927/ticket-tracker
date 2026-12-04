using Microsoft.EntityFrameworkCore;
using TicketTracker.Api.Data;
using TicketTracker.Api.Domain;

namespace TicketTracker.Api.Tickets;

public sealed record TicketListFilter(
    TicketStatus? Status,
    TicketPriority? Priority,
    string? Search,
    int Page,
    int PageSize);

public sealed record NewTicket(string Title, string? Description, TicketStatus Status, TicketPriority Priority);

public sealed record TicketUpdate(string Title, string? Description, TicketStatus Status, TicketPriority Priority);

public enum TicketUpdateOutcome
{
    Updated,
    NotFound,
    Conflict,
}

public sealed record TicketUpdateResult(TicketUpdateOutcome Outcome, TicketResponse? Ticket = null);

public interface ITicketService
{
    Task<PagedResponse<TicketResponse>> ListAsync(TicketListFilter filter, CancellationToken cancellationToken);

    Task<TicketResponse?> GetAsync(int id, CancellationToken cancellationToken);

    Task<TicketResponse> CreateAsync(NewTicket ticket, CancellationToken cancellationToken);

    Task<TicketUpdateResult> UpdateAsync(int id, TicketUpdate update, byte[] expectedVersion, CancellationToken cancellationToken);

    Task<TicketUpdateResult> ChangeStatusAsync(int id, TicketStatus status, byte[] expectedVersion, CancellationToken cancellationToken);

    Task<bool> DeleteAsync(int id, CancellationToken cancellationToken);

    Task<TicketSummaryResponse> GetSummaryAsync(CancellationToken cancellationToken);
}

/// <summary>
/// All ticket business logic. Controllers stay thin (HTTP concerns only) and this class stays
/// free of HTTP types, which keeps it easy to test against a real database.
/// </summary>
public sealed class TicketService(AppDbContext db, TimeProvider clock, ILogger<TicketService> logger) : ITicketService
{
    public async Task<PagedResponse<TicketResponse>> ListAsync(TicketListFilter filter, CancellationToken cancellationToken)
    {
        // Every filter is translated to SQL by EF Core and sent as a parameter: user input is never
        // concatenated into the query text, so SQL injection is not possible here.
        IQueryable<Ticket> query = db.Tickets.AsNoTracking();

        if (filter.Status is { } status)
        {
            query = query.Where(t => t.Status == status);
        }

        if (filter.Priority is { } priority)
        {
            query = query.Where(t => t.Priority == priority);
        }

        var search = filter.Search?.Trim();
        if (!string.IsNullOrEmpty(search))
        {
            // Translated to LIKE with the term escaped, so '%' or '_' typed by a user match literally.
            // Case-insensitivity comes from SQL Server's default (CI) collation.
            query = query.Where(t => t.Title.Contains(search));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var tickets = await query
            .OrderByDescending(t => t.CreatedAt)
            .ThenByDescending(t => t.Id) // tie-breaker keeps paging stable
            .Skip((filter.Page - 1) * filter.PageSize)
            .Take(filter.PageSize)
            .ToListAsync(cancellationToken);

        var totalPages = (int)Math.Ceiling(totalCount / (double)filter.PageSize);

        return new PagedResponse<TicketResponse>(
            tickets.Select(ToResponse).ToList(),
            filter.Page,
            filter.PageSize,
            totalCount,
            totalPages);
    }

    public async Task<TicketResponse?> GetAsync(int id, CancellationToken cancellationToken)
    {
        var ticket = await db.Tickets.AsNoTracking().SingleOrDefaultAsync(t => t.Id == id, cancellationToken);
        return ticket is null ? null : ToResponse(ticket);
    }

    public async Task<TicketResponse> CreateAsync(NewTicket newTicket, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var ticket = new Ticket
        {
            Title = newTicket.Title.Trim(),
            Description = NormalizeDescription(newTicket.Description),
            Status = newTicket.Status,
            Priority = newTicket.Priority,
            CreatedAt = now,
            UpdatedAt = now,
        };

        db.Tickets.Add(ticket);
        await db.SaveChangesAsync(cancellationToken);

        logger.LogInformation("Created ticket {TicketId}", ticket.Id);
        return ToResponse(ticket);
    }

    public Task<TicketUpdateResult> UpdateAsync(
        int id, TicketUpdate update, byte[] expectedVersion, CancellationToken cancellationToken) =>
        ApplyChangeAsync(id, expectedVersion, ticket =>
        {
            ticket.Title = update.Title.Trim();
            ticket.Description = NormalizeDescription(update.Description);
            ticket.Status = update.Status;
            ticket.Priority = update.Priority;
        }, cancellationToken);

    public Task<TicketUpdateResult> ChangeStatusAsync(
        int id, TicketStatus status, byte[] expectedVersion, CancellationToken cancellationToken) =>
        ApplyChangeAsync(id, expectedVersion, ticket => ticket.Status = status, cancellationToken);

    public async Task<bool> DeleteAsync(int id, CancellationToken cancellationToken)
    {
        // Single DELETE statement; no need to load the row first.
        var deleted = await db.Tickets.Where(t => t.Id == id).ExecuteDeleteAsync(cancellationToken);
        if (deleted > 0)
        {
            logger.LogInformation("Deleted ticket {TicketId}", id);
        }

        return deleted > 0;
    }

    public async Task<TicketSummaryResponse> GetSummaryAsync(CancellationToken cancellationToken)
    {
        // One GROUP BY query runs in SQL Server and returns at most 9 rows (3 statuses x 3 priorities).
        // No ticket rows are loaded into memory; we only add up the aggregated counts.
        var groups = await db.Tickets
            .GroupBy(t => new { t.Status, t.Priority })
            .Select(g => new { g.Key.Status, g.Key.Priority, Count = g.Count() })
            .ToListAsync(cancellationToken);

        int CountStatus(TicketStatus status) => groups.Where(g => g.Status == status).Sum(g => g.Count);
        int CountPriority(TicketPriority priority) => groups.Where(g => g.Priority == priority).Sum(g => g.Count);

        return new TicketSummaryResponse(
            Total: groups.Sum(g => g.Count),
            ByStatus: new StatusCounts(
                CountStatus(TicketStatus.Open),
                CountStatus(TicketStatus.InProgress),
                CountStatus(TicketStatus.Closed)),
            ByPriority: new PriorityCounts(
                CountPriority(TicketPriority.Low),
                CountPriority(TicketPriority.Medium),
                CountPriority(TicketPriority.High)));
    }

    private async Task<TicketUpdateResult> ApplyChangeAsync(
        int id, byte[] expectedVersion, Action<Ticket> change, CancellationToken cancellationToken)
    {
        var ticket = await db.Tickets.SingleOrDefaultAsync(t => t.Id == id, cancellationToken);
        if (ticket is null)
        {
            return new TicketUpdateResult(TicketUpdateOutcome.NotFound);
        }

        // Fast path: the client is already behind the stored version.
        if (!ticket.RowVersion.AsSpan().SequenceEqual(expectedVersion))
        {
            return new TicketUpdateResult(TicketUpdateOutcome.Conflict);
        }

        // Race-safe path: EF Core adds "WHERE row_version = @expected" to the UPDATE. If another
        // request changed the row in the meantime, no row matches and EF throws a concurrency exception.
        db.Entry(ticket).Property(t => t.RowVersion).OriginalValue = expectedVersion;

        change(ticket);
        ticket.UpdatedAt = clock.GetUtcNow();

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            logger.LogInformation("Concurrency conflict while updating ticket {TicketId}", id);
            return new TicketUpdateResult(TicketUpdateOutcome.Conflict);
        }

        return new TicketUpdateResult(TicketUpdateOutcome.Updated, ToResponse(ticket));
    }

    private static string? NormalizeDescription(string? description)
    {
        var trimmed = description?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    private static TicketResponse ToResponse(Ticket ticket) => new(
        ticket.Id,
        ticket.Title,
        ticket.Description,
        ticket.Status,
        ticket.Priority,
        ticket.CreatedAt,
        ticket.UpdatedAt,
        RowVersionCodec.Encode(ticket.RowVersion));
}
