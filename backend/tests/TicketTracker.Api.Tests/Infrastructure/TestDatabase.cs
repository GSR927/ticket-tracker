using Microsoft.EntityFrameworkCore;
using TicketTracker.Api.Data;

namespace TicketTracker.Api.Tests.Infrastructure;

/// <summary>A real SQL Server database created with the app's own EF Core migrations and dropped afterwards.</summary>
public sealed class TestDatabase : IAsyncDisposable
{
    private TestDatabase(string connectionString) => ConnectionString = connectionString;

    public string ConnectionString { get; }

    public static async Task<TestDatabase> CreateAsync(SqlServerFixture server)
    {
        var database = new TestDatabase(server.NewDatabaseConnectionString());
        await using var context = database.CreateContext();
        // Applying the real migrations means every test run also proves the migrations work.
        await context.Database.MigrateAsync();
        return database;
    }

    public AppDbContext CreateContext() => CreateContext(ConnectionString);

    public static AppDbContext CreateContext(string connectionString) =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseSqlServer(connectionString).Options);

    public static async Task DropAsync(string connectionString)
    {
        await using var context = CreateContext(connectionString);
        await context.Database.EnsureDeletedAsync();
    }

    public async ValueTask DisposeAsync() => await DropAsync(ConnectionString);
}
