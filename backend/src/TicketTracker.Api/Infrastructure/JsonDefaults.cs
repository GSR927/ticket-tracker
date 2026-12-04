using System.Text.Json;
using System.Text.Json.Serialization;

namespace TicketTracker.Api.Infrastructure;

/// <summary>
/// One JSON contract for the whole API: snake_case property names (matching the data model in the
/// brief, e.g. <c>created_at</c>) and enums as snake_case strings (e.g. <c>"in_progress"</c>).
/// </summary>
public static class JsonDefaults
{
    public static readonly JsonNamingPolicy NamingPolicy = JsonNamingPolicy.SnakeCaseLower;

    public static void Apply(JsonSerializerOptions options)
    {
        options.PropertyNamingPolicy = NamingPolicy;
        options.PropertyNameCaseInsensitive = false;
        // Numbers are rejected for enums ("status": 2) so only the documented names are accepted.
        options.Converters.Add(new JsonStringEnumConverter(NamingPolicy, allowIntegerValues: false));
    }

    public static JsonSerializerOptions Create()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        Apply(options);
        return options;
    }
}
