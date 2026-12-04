using Microsoft.EntityFrameworkCore;
using TicketTracker.Api.Auth;
using TicketTracker.Api.Data;
using TicketTracker.Api.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

// Tickets are small JSON documents; reject oversized bodies early (default would be ~30 MB).
builder.WebHost.ConfigureKestrel(kestrel => kestrel.Limits.MaxRequestBodySize = 1024 * 1024);

builder.Services
    .AddTicketTrackerDatabase()
    .AddTicketTrackerAuth()
    .AddTicketTrackerApi();

var app = builder.Build();

// ---- HTTP pipeline (order matters) ----
app.UseExceptionHandler();   // unhandled exceptions -> 500 ProblemDetails, no stack traces leaked
app.UseStatusCodePages();    // empty 401/403/404/429 responses -> ProblemDetails bodies
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseSecurityHeaders();

if (app.Configuration.GetValue<bool>("Swagger:Enabled"))
{
    app.MapOpenApi();          // /openapi/v1.json
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "Support Ticket Tracker API v1");
        options.RoutePrefix = "swagger";
        options.DocumentTitle = "Ticket Tracker API";
    });
}

// When the React build is copied into wwwroot (Azure single-app deployment), serve it from here
// too, so the browser talks to one origin and no CORS configuration is needed.
var hostsSpa = app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists;
if (hostsSpa)
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
}

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHealthChecks("/health");

if (hostsSpa)
{
    // Unknown /api routes must stay JSON 404s instead of returning the React page.
    app.MapFallback("/api/{**path}", () => Results.Problem(statusCode: StatusCodes.Status404NotFound));
    app.MapFallbackToFile("index.html");
}

// Opt-in automatic migrations (Development / demo). Production deployments apply migrations as a
// separate pipeline step so the running app does not need schema-changing (DDL) permissions.
if (app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
}

await app.RunAsync();

/// <summary>Exposed so integration tests can host the app with WebApplicationFactory.</summary>
public partial class Program
{
}
