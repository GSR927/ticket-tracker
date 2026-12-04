using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using TicketTracker.Api.Domain;
using TicketTracker.Api.Tests.Infrastructure;
using TicketTracker.Api.Tickets;

namespace TicketTracker.Api.Tests.Tickets;

/// <summary>
/// End-to-end HTTP tests: routing, model validation, auth, status codes, ProblemDetails and the JSON
/// contract, all running through the real middleware pipeline against a real SQL Server database.
/// </summary>
[Collection(SqlServerCollection.Name)]
public sealed class TicketsApiTests(SqlServerFixture sqlServer) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = TicketTrackerApiFactory.Json;
    private TicketTrackerApiFactory _factory = null!;

    public Task InitializeAsync()
    {
        _factory = new TicketTrackerApiFactory(sqlServer.NewDatabaseConnectionString());
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    [Fact]
    public async Task Create_requires_a_signed_in_user()
    {
        using var anonymous = _factory.CreateHttpsClient();

        var response = await anonymous.PostAsJsonAsync("/api/tickets", new { title = "No session" }, Json);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public async Task Create_without_a_title_returns_400_problem_details(string? title)
    {
        using var client = await CreateSignedInClientAsync();

        var response = await client.PostAsJsonAsync("/api/tickets", new { title, priority = "high" }, Json);

        await AssertValidationErrorAsync(response, "title");
    }

    [Fact]
    public async Task Create_with_a_title_longer_than_120_characters_returns_400()
    {
        using var client = await CreateSignedInClientAsync();

        var response = await client.PostAsJsonAsync("/api/tickets", new { title = new string('x', 121) }, Json);

        await AssertValidationErrorAsync(response, "title");
    }

    [Fact]
    public async Task Create_rejects_unknown_fields_such_as_id()
    {
        using var client = await CreateSignedInClientAsync();

        var response = await client.PostAsJsonAsync("/api/tickets", new { id = 999, title = "Mass assignment?" }, Json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Create_returns_201_with_location_and_a_snake_case_body()
    {
        using var client = await CreateSignedInClientAsync();

        var response = await client.PostAsJsonAsync(
            "/api/tickets",
            new { title = "Laptop will not boot", description = "Black screen after BIOS logo", priority = "high" },
            Json);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = body.RootElement;
        var id = root.GetProperty("id").GetInt32();
        Assert.Equal($"/api/tickets/{id}", response.Headers.Location?.AbsolutePath);
        Assert.Equal("Laptop will not boot", root.GetProperty("title").GetString());
        Assert.Equal("open", root.GetProperty("status").GetString());
        Assert.Equal("high", root.GetProperty("priority").GetString());
        Assert.True(root.TryGetProperty("created_at", out _));
        Assert.True(root.TryGetProperty("updated_at", out _));
    }

    [Fact]
    public async Task Get_of_an_unknown_ticket_returns_404_problem_details()
    {
        using var client = _factory.CreateHttpsClient();

        var response = await client.GetAsync("/api/tickets/123456");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(404, body.RootElement.GetProperty("status").GetInt32());
        Assert.Equal("Ticket not found.", body.RootElement.GetProperty("title").GetString());
    }

    [Theory]
    [InlineData("/api/tickets?status=pending", "status")]
    [InlineData("/api/tickets?status=1", "status")]
    [InlineData("/api/tickets?priority=urgent", "priority")]
    [InlineData("/api/tickets?page=0", "page")]
    [InlineData("/api/tickets?page_size=500", "page_size")]
    public async Task List_with_invalid_query_parameters_returns_400(string url, string field)
    {
        using var client = _factory.CreateHttpsClient();

        var response = await client.GetAsync(url);

        await AssertValidationErrorAsync(response, field);
    }

    [Fact]
    public async Task List_supports_status_filter_title_search_and_pagination_end_to_end()
    {
        using var client = await CreateSignedInClientAsync();
        var printer = await CreateTicketAsync(client, "Printer offline");
        await CreateTicketAsync(client, "Printer out of toner");
        await CreateTicketAsync(client, "Email bouncing");
        await ChangeStatusAsync(client, printer, "in_progress");

        var byStatus = await client.GetFromJsonAsync<PagedResponse<TicketResponse>>("/api/tickets?status=in_progress", Json);
        var bySearch = await client.GetFromJsonAsync<PagedResponse<TicketResponse>>("/api/tickets?search=PRINTER&page_size=1", Json);

        Assert.NotNull(byStatus);
        var only = Assert.Single(byStatus.Items);
        Assert.Equal(printer.Id, only.Id);
        Assert.Equal(TicketStatus.InProgress, only.Status);

        Assert.NotNull(bySearch);
        Assert.Single(bySearch.Items);
        Assert.Equal(2, bySearch.TotalCount);
        Assert.Equal(2, bySearch.TotalPages);
    }

    [Fact]
    public async Task Patch_status_with_a_stale_version_returns_409()
    {
        using var client = await CreateSignedInClientAsync();
        var ticket = await CreateTicketAsync(client, "Wi-Fi slow in meeting room");
        await ChangeStatusAsync(client, ticket, "in_progress");

        // Second update still uses the version from before the first update.
        var response = await client.PatchAsJsonAsync(
            $"/api/tickets/{ticket.Id}/status", new { status = "closed", version = ticket.Version }, Json);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Put_replaces_all_editable_fields()
    {
        using var client = await CreateSignedInClientAsync();
        var ticket = await CreateTicketAsync(client, "Old title");

        var response = await client.PutAsJsonAsync(
            $"/api/tickets/{ticket.Id}",
            new { title = "New title", description = "Now with details", status = "closed", priority = "low", version = ticket.Version },
            Json);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var updated = await response.Content.ReadFromJsonAsync<TicketResponse>(Json);
        Assert.NotNull(updated);
        Assert.Equal("New title", updated.Title);
        Assert.Equal("Now with details", updated.Description);
        Assert.Equal(TicketStatus.Closed, updated.Status);
        Assert.Equal(TicketPriority.Low, updated.Priority);
    }

    [Fact]
    public async Task Delete_removes_the_ticket()
    {
        using var client = await CreateSignedInClientAsync();
        var ticket = await CreateTicketAsync(client, "Duplicate ticket");

        var delete = await client.DeleteAsync($"/api/tickets/{ticket.Id}");
        var get = await client.GetAsync($"/api/tickets/{ticket.Id}");
        var deleteAgain = await client.DeleteAsync($"/api/tickets/{ticket.Id}");

        Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, get.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, deleteAgain.StatusCode);
    }

    [Fact]
    public async Task Summary_reports_counts_per_status_and_priority()
    {
        using var client = await CreateSignedInClientAsync();
        var first = await CreateTicketAsync(client, "One", priority: "high");
        await CreateTicketAsync(client, "Two", priority: "high");
        await CreateTicketAsync(client, "Three", priority: "low");
        await ChangeStatusAsync(client, first, "closed");

        var summary = await client.GetFromJsonAsync<TicketSummaryResponse>("/api/tickets/summary", Json);

        Assert.NotNull(summary);
        Assert.Equal(3, summary.Total);
        Assert.Equal(new StatusCounts(Open: 2, InProgress: 0, Closed: 1), summary.ByStatus);
        Assert.Equal(new PriorityCounts(Low: 1, Medium: 0, High: 2), summary.ByPriority);
    }

    [Fact]
    public async Task Api_responses_carry_security_headers()
    {
        using var client = _factory.CreateHttpsClient();

        var response = await client.GetAsync("/api/tickets");

        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", response.Headers.GetValues("X-Frame-Options").Single());
        Assert.Contains("frame-ancestors 'none'", response.Headers.GetValues("Content-Security-Policy").Single());
    }

    // ---------------------------------------------------------------------------------------------

    private async Task<HttpClient> CreateSignedInClientAsync()
    {
        var client = _factory.CreateHttpsClient();
        var register = await client.PostAsJsonAsync(
            "/api/auth/register",
            new { email = $"agent-{Guid.NewGuid():N}@example.com", password = "correct horse battery staple" },
            Json);
        Assert.Equal(HttpStatusCode.Created, register.StatusCode);
        return client;
    }

    private static async Task<TicketResponse> CreateTicketAsync(HttpClient client, string title, string priority = "medium")
    {
        var response = await client.PostAsJsonAsync("/api/tickets", new { title, priority }, Json);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<TicketResponse>(Json))!;
    }

    private static async Task<TicketResponse> ChangeStatusAsync(HttpClient client, TicketResponse ticket, string status)
    {
        var response = await client.PatchAsJsonAsync(
            $"/api/tickets/{ticket.Id}/status", new { status, version = ticket.Version }, Json);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<TicketResponse>(Json))!;
    }

    private static async Task AssertValidationErrorAsync(HttpResponseMessage response, string field)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);

        var content = await response.Content.ReadAsStringAsync();
        using var body = JsonDocument.Parse(content);
        Assert.True(
            body.RootElement.GetProperty("errors").TryGetProperty(field, out _),
            $"Expected a validation error for '{field}' but got: {content}");
    }
}
