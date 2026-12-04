using Microsoft.Data.SqlClient;
using Testcontainers.MsSql;

namespace TicketTracker.Api.Tests.Infrastructure;

/// <summary>
/// Provides a real SQL Server for the whole test run.
/// <para>
/// By default a throw-away SQL Server 2022 container is started with Testcontainers (needs Docker).
/// To use an existing server instead — for example LocalDB on Windows — set the environment variable
/// <c>TICKETTRACKER_TEST_SQLSERVER</c> to a server-level connection string, e.g.
/// <c>Server=(localdb)\MSSQLLocalDB;Integrated Security=true;TrustServerCertificate=true</c>.
/// </para>
/// Each test gets its own freshly migrated database, so tests never see each other's data.
/// </summary>
public sealed class SqlServerFixture : IAsyncLifetime
{
    public const string ServerConnectionStringVariable = "TICKETTRACKER_TEST_SQLSERVER";
    private const string SqlServerImage = "mcr.microsoft.com/mssql/server:2022-latest";

    private MsSqlContainer? _container;
    private string _serverConnectionString = string.Empty;

    public async Task InitializeAsync()
    {
        var external = Environment.GetEnvironmentVariable(ServerConnectionStringVariable);
        if (!string.IsNullOrWhiteSpace(external))
        {
            _serverConnectionString = external;
            return;
        }

        _container = new MsSqlBuilder().WithImage(SqlServerImage).Build();
        await _container.StartAsync();
        _serverConnectionString = _container.GetConnectionString();
    }

    public async Task DisposeAsync()
    {
        if (_container is not null)
        {
            await _container.DisposeAsync();
        }
    }

    /// <summary>Connection string for a new, uniquely named (not yet created) database on the shared server.</summary>
    public string NewDatabaseConnectionString()
    {
        var builder = new SqlConnectionStringBuilder(_serverConnectionString)
        {
            InitialCatalog = $"tickettracker_test_{Guid.NewGuid():N}",
        };
        return builder.ConnectionString;
    }
}

[CollectionDefinition(Name)]
public sealed class SqlServerCollection : ICollectionFixture<SqlServerFixture>
{
    public const string Name = "SQL Server";
}
