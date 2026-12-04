using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using TicketTracker.Api.Auth;
using TicketTracker.Api.Tests.Infrastructure;

namespace TicketTracker.Api.Tests.Auth;

[Collection(SqlServerCollection.Name)]
public sealed class AuthApiTests(SqlServerFixture sqlServer) : IAsyncLifetime
{
    private const string Password = "correct horse battery staple";
    private static readonly JsonSerializerOptions Json = TicketTrackerApiFactory.Json;
    private TicketTrackerApiFactory _factory = null!;

    public Task InitializeAsync()
    {
        _factory = new TicketTrackerApiFactory(sqlServer.NewDatabaseConnectionString());
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    [Fact]
    public async Task Register_sets_an_HttpOnly_Secure_SameSite_Strict_session_cookie()
    {
        using var client = _factory.CreateHttpsClient(handleCookies: false);

        var response = await client.PostAsJsonAsync("/api/auth/register", new { email = NewEmail(), password = Password }, Json);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        Assert.StartsWith("__Host-tt_session=", cookie);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("path=/", cookie, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Me_returns_the_signed_in_user_and_logout_ends_the_session()
    {
        using var client = _factory.CreateHttpsClient();
        var email = NewEmail();
        await client.PostAsJsonAsync("/api/auth/register", new { email, password = Password }, Json);

        var me = await client.GetFromJsonAsync<UserResponse>("/api/auth/me", Json);
        var logout = await client.PostAsync("/api/auth/logout", content: null);
        var meAfterLogout = await client.GetAsync("/api/auth/me");

        Assert.Equal(email, me?.Email);
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, meAfterLogout.StatusCode);
    }

    [Fact]
    public async Task Login_succeeds_with_the_right_password_and_e_mail_in_any_case()
    {
        var email = NewEmail();
        using (var registerClient = _factory.CreateHttpsClient())
        {
            await registerClient.PostAsJsonAsync("/api/auth/register", new { email, password = Password }, Json);
        }

        using var client = _factory.CreateHttpsClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new { email = email.ToUpperInvariant(), password = Password }, Json);

        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Login_with_a_wrong_password_or_unknown_e_mail_returns_the_same_401()
    {
        var email = NewEmail();
        using var client = _factory.CreateHttpsClient(handleCookies: false);
        await client.PostAsJsonAsync("/api/auth/register", new { email, password = Password }, Json);

        var wrongPassword = await client.PostAsJsonAsync("/api/auth/login", new { email, password = "not the password" }, Json);
        var unknownUser = await client.PostAsJsonAsync("/api/auth/login", new { email = NewEmail(), password = Password }, Json);

        foreach (var response in new[] { wrongPassword, unknownUser })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.False(response.Headers.Contains("Set-Cookie"));
            using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            Assert.Equal("Invalid e-mail or password.", body.RootElement.GetProperty("title").GetString());
        }
    }

    [Fact]
    public async Task Registering_the_same_e_mail_twice_returns_409()
    {
        var email = NewEmail();
        using var client = _factory.CreateHttpsClient(handleCookies: false);

        var first = await client.PostAsJsonAsync("/api/auth/register", new { email, password = Password }, Json);
        var second = await client.PostAsJsonAsync("/api/auth/register", new { email = $"  {email.ToUpperInvariant()} ", password = Password }, Json);

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
    }

    [Fact]
    public async Task Register_rejects_short_passwords()
    {
        using var client = _factory.CreateHttpsClient(handleCookies: false);

        var response = await client.PostAsJsonAsync("/api/auth/register", new { email = NewEmail(), password = "short" }, Json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Tampered_tokens_are_rejected()
    {
        using var client = _factory.CreateHttpsClient(handleCookies: false);
        var forged = "eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0."; // {"alg":"none"} {"sub":"1"}
        client.DefaultRequestHeaders.Authorization = new("Bearer", forged);

        var response = await client.GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Login_is_rate_limited_per_client()
    {
        await using var strictFactory = new TicketTrackerApiFactory(
            sqlServer.NewDatabaseConnectionString(),
            new Dictionary<string, string?> { ["Auth:AuthRequestsPerMinute"] = "3" });
        using var client = strictFactory.CreateHttpsClient(handleCookies: false);

        var statusCodes = new List<HttpStatusCode>();
        for (var attempt = 0; attempt < 4; attempt++)
        {
            var response = await client.PostAsJsonAsync("/api/auth/login", new { email = NewEmail(), password = "guess" }, Json);
            statusCodes.Add(response.StatusCode);
        }

        Assert.Equal(
            new[] { HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, HttpStatusCode.TooManyRequests },
            statusCodes);
    }

    private static string NewEmail() => $"agent-{Guid.NewGuid():N}@example.com";
}
