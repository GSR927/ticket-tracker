using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using TicketTracker.Api.Infrastructure;

namespace TicketTracker.Api.Tests.Infrastructure;

/// <summary>
/// Hosts the real API in memory (full middleware pipeline, real SQL Server database) for HTTP-level tests.
/// </summary>
public sealed class TicketTrackerApiFactory(
    string connectionString,
    IReadOnlyDictionary<string, string?>? settingOverrides = null) : WebApplicationFactory<Program>
{
    // Test-only key, used solely by this in-memory host.
    private const string TestSigningKey = "integration-tests-only-signing-key-0123456789";

    public static JsonSerializerOptions Json { get; } = JsonDefaults.Create();

    public string ConnectionString { get; } = connectionString;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) =>
        {
            var settings = new Dictionary<string, string?>
            {
                ["ConnectionStrings:Default"] = ConnectionString,
                ["Jwt:SigningKey"] = TestSigningKey,
                ["Auth:AuthRequestsPerMinute"] = "1000",
                ["Database:MigrateOnStartup"] = "true",
            };

            foreach (var (key, value) in settingOverrides ?? new Dictionary<string, string?>())
            {
                settings[key] = value;
            }

            configuration.AddInMemoryCollection(settings);
        });
    }

    /// <summary>Client that talks HTTPS (so Secure cookies round-trip) and keeps cookies between calls.</summary>
    public HttpClient CreateHttpsClient(bool handleCookies = true) => CreateClient(new WebApplicationFactoryClientOptions
    {
        BaseAddress = new Uri("https://localhost"),
        HandleCookies = handleCookies,
        AllowAutoRedirect = false,
    });

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await TestDatabase.DropAsync(ConnectionString);
    }
}
