using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace TicketTracker.Api.Data;

/// <summary>
/// Used only by the EF Core tools (<c>dotnet ef migrations add</c>, migration bundles).
/// It keeps the tools independent of the web host, so they need no JWT key or other app secrets.
/// The connection string can be overridden with <c>--connection</c> or the environment variable below.
/// </summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    private const string EnvironmentVariable = "TICKETTRACKER_MIGRATIONS_CONNECTION";
    private const string LocalDbFallback =
        "Server=(localdb)\\MSSQLLocalDB;Database=TicketTracker;Trusted_Connection=True;TrustServerCertificate=True";

    public AppDbContext CreateDbContext(string[] args)
    {
        var connectionString = Environment.GetEnvironmentVariable(EnvironmentVariable);
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            connectionString = LocalDbFallback;
        }

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlServer(connectionString)
            .Options;

        return new AppDbContext(options);
    }
}
