using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.ModelBinding.Metadata;
using Microsoft.EntityFrameworkCore;
using TicketTracker.Api.Data;
using TicketTracker.Api.Tickets;

namespace TicketTracker.Api.Infrastructure;

public static class ApiServiceCollectionExtensions
{
    public static IServiceCollection AddTicketTrackerDatabase(this IServiceCollection services)
    {
        // The connection string is read when the first DbContext is created, so tests and hosting
        // environments can supply it through any configuration source (user-secrets, env vars, ...).
        services.AddDbContext<AppDbContext>((serviceProvider, options) =>
        {
            var connectionString = serviceProvider.GetRequiredService<IConfiguration>().GetConnectionString("Default");
            if (string.IsNullOrWhiteSpace(connectionString))
            {
                throw new InvalidOperationException(
                    "ConnectionStrings:Default is not configured. See README → Configuration.");
            }

            // Retries transient failures (e.g. Azure SQL serverless waking up from auto-pause).
            options.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure(
                maxRetryCount: 5,
                maxRetryDelay: TimeSpan.FromSeconds(10),
                errorNumbersToAdd: null));
        });

        services.AddHealthChecks().AddDbContextCheck<AppDbContext>("database");
        return services;
    }

    public static IServiceCollection AddTicketTrackerApi(this IServiceCollection services)
    {
        services.AddSingleton(TimeProvider.System);
        services.AddScoped<ITicketService, TicketService>();

        services
            .AddControllers(options =>
            {
                // Validation error keys use the JSON names ("title", "page_size") rather than C# names.
                options.ModelMetadataDetailsProviders.Add(
                    new SystemTextJsonValidationMetadataProvider(JsonDefaults.NamingPolicy));
            })
            .AddJsonOptions(options =>
            {
                JsonDefaults.Apply(options.JsonSerializerOptions);
                // Unknown fields (e.g. "id" or "created_at" in a create request) are rejected, not ignored.
                options.JsonSerializerOptions.UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow;
                // Don't echo raw serializer exception text (which contains .NET type names) to clients.
                options.AllowInputFormatterExceptionMessages = false;
            });

        // Minimal-API JSON options are what the built-in OpenAPI generator reads, so keep them identical.
        services.ConfigureHttpJsonOptions(options => JsonDefaults.Apply(options.SerializerOptions));

        // RFC 9457 problem details for every error: validation (400), 401, 404, 409, 429 and 500.
        services.AddProblemDetails();

        services.AddOpenApi(options =>
        {
            options.AddDocumentTransformer((document, _, _) =>
            {
                document.Info.Title = "Support Ticket Tracker API";
                document.Info.Version = "v1";
                document.Info.Description =
                    "Manage support tickets. Reading is public; to create, edit or delete, first call " +
                    "POST /api/auth/register or POST /api/auth/login — the session cookie is then sent automatically.";
                return Task.CompletedTask;
            });
        });

        return services;
    }
}
