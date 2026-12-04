using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using TicketTracker.Api.Data;
using TicketTracker.Api.Domain;
using TicketTracker.Api.Tests.Infrastructure;
using TicketTracker.Api.Tickets;

namespace TicketTracker.Api.Tests.Tickets;

/// <summary>Business-logic tests for <see cref="TicketService"/> against a real, migrated SQL Server database.</summary>
[Collection(SqlServerCollection.Name)]
public sealed class TicketServiceTests(SqlServerFixture sqlServer) : IAsyncLifetime
{
    private readonly FakeClock _clock = new(new DateTimeOffset(2026, 1, 5, 9, 0, 0, TimeSpan.Zero));
    private TestDatabase _database = null!;

    public async Task InitializeAsync() => _database = await TestDatabase.CreateAsync(sqlServer);

    public async Task DisposeAsync() => await _database.DisposeAsync();

    [Fact]
    public async Task Create_trims_input_stamps_timestamps_and_persists_the_ticket()
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);

        var created = await service.CreateAsync(
            new NewTicket("  Printer on floor 3 is jammed  ", "   ", TicketStatus.Open, TicketPriority.High),
            CancellationToken.None);

        Assert.True(created.Id > 0);
        Assert.Equal("Printer on floor 3 is jammed", created.Title);
        Assert.Null(created.Description); // whitespace-only description is stored as "no description"
        Assert.Equal(TicketPriority.High, created.Priority);
        Assert.Equal(_clock.Now, created.CreatedAt);
        Assert.Equal(created.CreatedAt, created.UpdatedAt);
        Assert.True(RowVersionCodec.TryDecode(created.Version, out _));

        await using var verify = _database.CreateContext();
        var stored = await verify.Tickets.SingleAsync();
        Assert.Equal("Printer on floor 3 is jammed", stored.Title);
        Assert.Equal(TicketStatus.Open, stored.Status);
    }

    [Fact]
    public async Task List_filters_by_status()
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);
        await SeedAsync(service, "Cannot log in", TicketStatus.Open);
        var inProgress = await SeedAsync(service, "VPN keeps dropping", TicketStatus.InProgress);
        await SeedAsync(service, "Password reset", TicketStatus.Closed);

        var page = await service.ListAsync(Filter(status: TicketStatus.InProgress), CancellationToken.None);

        var only = Assert.Single(page.Items);
        Assert.Equal(inProgress.Id, only.Id);
        Assert.Equal(1, page.TotalCount);
    }

    [Theory]
    [InlineData("vpn", "VPN keeps dropping")]          // case-insensitive
    [InlineData("%", "Battery stuck at 100%")]         // '%' is matched literally, not as a wildcard
    [InlineData("_", "Error in invoice_export job")]   // '_' is matched literally, not as a wildcard
    public async Task List_search_matches_title_substring_and_treats_wildcards_literally(string search, string expectedTitle)
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);
        await SeedAsync(service, "VPN keeps dropping");
        await SeedAsync(service, "Battery stuck at 100%");
        await SeedAsync(service, "Error in invoice_export job");
        await SeedAsync(service, "Monitor flickers");

        var page = await service.ListAsync(Filter(search: search), CancellationToken.None);

        var only = Assert.Single(page.Items);
        Assert.Equal(expectedTitle, only.Title);
    }

    [Fact]
    public async Task List_returns_newest_first_with_correct_paging_metadata()
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);
        var tickets = new List<TicketResponse>();
        for (var i = 1; i <= 5; i++)
        {
            tickets.Add(await SeedAsync(service, $"Ticket {i}"));
        }

        var page = await service.ListAsync(Filter(page: 2, pageSize: 2), CancellationToken.None);

        // Newest first: [5, 4] [3, 2] [1] -> page 2 holds tickets 3 and 2.
        Assert.Equal(new[] { "Ticket 3", "Ticket 2" }, page.Items.Select(t => t.Title));
        Assert.Equal(2, page.Page);
        Assert.Equal(2, page.PageSize);
        Assert.Equal(5, page.TotalCount);
        Assert.Equal(3, page.TotalPages);
    }

    [Fact]
    public async Task ChangeStatus_with_current_version_updates_the_ticket_and_its_version()
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);
        var ticket = await SeedAsync(service, "Outlook crashes on start");
        _clock.Advance(TimeSpan.FromMinutes(5));

        var result = await service.ChangeStatusAsync(ticket.Id, TicketStatus.InProgress, Decode(ticket.Version), CancellationToken.None);

        Assert.Equal(TicketUpdateOutcome.Updated, result.Outcome);
        Assert.NotNull(result.Ticket);
        Assert.Equal(TicketStatus.InProgress, result.Ticket.Status);
        Assert.Equal(_clock.Now, result.Ticket.UpdatedAt);
        Assert.Equal(ticket.CreatedAt, result.Ticket.CreatedAt);
        Assert.NotEqual(ticket.Version, result.Ticket.Version);
    }

    [Fact]
    public async Task ChangeStatus_with_a_stale_version_returns_conflict_and_keeps_the_newer_change()
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);
        var ticket = await SeedAsync(service, "Shared drive is read-only");
        var staleVersion = Decode(ticket.Version);

        var first = await service.ChangeStatusAsync(ticket.Id, TicketStatus.Closed, staleVersion, CancellationToken.None);
        var second = await service.ChangeStatusAsync(ticket.Id, TicketStatus.InProgress, staleVersion, CancellationToken.None);

        Assert.Equal(TicketUpdateOutcome.Updated, first.Outcome);
        Assert.Equal(TicketUpdateOutcome.Conflict, second.Outcome);

        await using var verify = _database.CreateContext();
        Assert.Equal(TicketStatus.Closed, (await verify.Tickets.SingleAsync()).Status);
    }

    [Fact]
    public async Task Update_of_a_missing_ticket_returns_not_found()
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);

        var result = await service.UpdateAsync(
            404,
            new TicketUpdate("Anything", null, TicketStatus.Open, TicketPriority.Low),
            new byte[8],
            CancellationToken.None);

        Assert.Equal(TicketUpdateOutcome.NotFound, result.Outcome);
    }

    [Fact]
    public async Task Summary_counts_per_status_and_priority_including_empty_buckets()
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);
        await SeedAsync(service, "A", TicketStatus.Open, TicketPriority.High);
        await SeedAsync(service, "B", TicketStatus.Open, TicketPriority.Low);
        await SeedAsync(service, "C", TicketStatus.Closed, TicketPriority.High);

        var summary = await service.GetSummaryAsync(CancellationToken.None);

        Assert.Equal(3, summary.Total);
        Assert.Equal(new StatusCounts(Open: 2, InProgress: 0, Closed: 1), summary.ByStatus);
        Assert.Equal(new PriorityCounts(Low: 1, Medium: 0, High: 2), summary.ByPriority);
    }

    [Fact]
    public async Task Delete_removes_the_ticket_and_reports_missing_ones()
    {
        await using var context = _database.CreateContext();
        var service = CreateService(context);
        var ticket = await SeedAsync(service, "Delete me");

        Assert.True(await service.DeleteAsync(ticket.Id, CancellationToken.None));
        Assert.False(await service.DeleteAsync(ticket.Id, CancellationToken.None));
        Assert.Null(await service.GetAsync(ticket.Id, CancellationToken.None));
    }

    private TicketService CreateService(AppDbContext context) =>
        new(context, _clock, NullLogger<TicketService>.Instance);

    private async Task<TicketResponse> SeedAsync(
        TicketService service,
        string title,
        TicketStatus status = TicketStatus.Open,
        TicketPriority priority = TicketPriority.Medium)
    {
        var ticket = await service.CreateAsync(new NewTicket(title, null, status, priority), CancellationToken.None);
        _clock.Advance(TimeSpan.FromMinutes(1)); // distinct created_at values make ordering deterministic
        return ticket;
    }

    private static TicketListFilter Filter(
        TicketStatus? status = null, string? search = null, int page = 1, int pageSize = 10) =>
        new(status, Priority: null, search, page, pageSize);

    private static byte[] Decode(string version) =>
        RowVersionCodec.TryDecode(version, out var bytes) ? bytes : throw new InvalidOperationException("Bad version");
}
