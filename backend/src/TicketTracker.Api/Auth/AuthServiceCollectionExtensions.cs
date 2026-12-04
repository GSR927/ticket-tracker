using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using TicketTracker.Api.Domain;

namespace TicketTracker.Api.Auth;

public static class RateLimitPolicies
{
    public const string Auth = "auth";
}

public static class AuthServiceCollectionExtensions
{
    public static IServiceCollection AddTicketTrackerAuth(this IServiceCollection services)
    {
        // Options are bound lazily and validated when the app starts: a missing or short signing key
        // stops the app immediately with a clear message instead of failing on the first request.
        services.AddOptions<JwtOptions>()
            .BindConfiguration(JwtOptions.SectionName)
            .ValidateDataAnnotations()
            .Validate(
                o => !o.SigningKey.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase),
                "Jwt:SigningKey still contains the placeholder value. Generate a real random key.")
            .ValidateOnStart();

        services.AddOptions<AuthOptions>()
            .BindConfiguration(AuthOptions.SectionName)
            .ValidateDataAnnotations()
            .ValidateOnStart();

        services.AddScoped<AuthService>();
        services.AddSingleton<JwtTokenService>();
        services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();

        // Configure the JWT handler from the validated options (resolved lazily, after configuration is complete).
        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<IOptions<JwtOptions>, IOptions<AuthOptions>>((bearer, jwtOptions, authOptions) =>
            {
                var jwt = jwtOptions.Value;
                var cookieName = authOptions.Value.CookieName;

                bearer.MapInboundClaims = false; // keep standard claim names such as "sub"
                bearer.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = jwt.Issuer,
                    ValidateAudience = true,
                    ValidAudience = jwt.Audience,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = JwtTokenService.CreateSigningKey(jwt),
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha256], // refuse "alg: none" and algorithm swaps
                    ValidateLifetime = true,
                    RequireExpirationTime = true,
                    ClockSkew = TimeSpan.FromSeconds(30),
                };

                bearer.Events = new JwtBearerEvents
                {
                    // Browsers authenticate with the HttpOnly cookie; API tools (Swagger, curl) may still
                    // send a standard "Authorization: Bearer" header, which takes precedence.
                    OnMessageReceived = context =>
                    {
                        if (string.IsNullOrEmpty(context.Request.Headers.Authorization)
                            && context.Request.Cookies.TryGetValue(cookieName, out var token))
                        {
                            context.Token = token;
                        }

                        return Task.CompletedTask;
                    },
                };
            });

        services.AddAuthorization();

        // Brute-force protection for login/register: a fixed window per client IP address.
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(RateLimitPolicies.Auth, httpContext =>
            {
                var permitLimit = httpContext.RequestServices
                    .GetRequiredService<IOptions<AuthOptions>>().Value.AuthRequestsPerMinute;

                return RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = permitLimit,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0,
                    });
            });
        });

        return services;
    }
}
