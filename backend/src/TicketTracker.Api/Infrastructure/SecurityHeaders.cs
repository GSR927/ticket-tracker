namespace TicketTracker.Api.Infrastructure;

/// <summary>Adds defensive HTTP response headers to every response.</summary>
public static class SecurityHeaders
{
    // The React app only loads its own scripts, styles, fonts and images and only talks to its own API.
    // 'unsafe-inline' for styles is needed for style attributes set by the animation/chart libraries;
    // scripts stay strict ('self' only), which is what matters for XSS.
    private const string SpaPolicy =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
        "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; " +
        "frame-ancestors 'none'";

    // JSON responses never need to load anything.
    private const string ApiPolicy = "default-src 'none'; frame-ancestors 'none'";

    // Swagger UI (a developer tool) uses inline bootstrap code.
    private const string SwaggerPolicy =
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data:; frame-ancestors 'none'";

    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            var headers = context.Response.Headers;
            headers["X-Content-Type-Options"] = "nosniff";
            headers["X-Frame-Options"] = "DENY";
            headers["Referrer-Policy"] = "no-referrer";
            headers["Cross-Origin-Opener-Policy"] = "same-origin";
            headers["Cross-Origin-Resource-Policy"] = "same-origin";
            headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()";

            var path = context.Request.Path;
            if (path.StartsWithSegments("/api") || path.StartsWithSegments("/openapi") || path.StartsWithSegments("/health"))
            {
                headers["Content-Security-Policy"] = ApiPolicy;
                // API data is user-specific and changes constantly: never store it in any cache.
                headers.CacheControl = "no-store";
            }
            else if (path.StartsWithSegments("/swagger"))
            {
                headers["Content-Security-Policy"] = SwaggerPolicy;
            }
            else
            {
                headers["Content-Security-Policy"] = SpaPolicy;
            }

            await next(context);
        });
}
