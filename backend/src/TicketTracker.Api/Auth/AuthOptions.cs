using System.ComponentModel.DataAnnotations;

namespace TicketTracker.Api.Auth;

/// <summary>Settings for signing JWTs. Bound from the <c>Jwt</c> configuration section.</summary>
public sealed class JwtOptions
{
    public const string SectionName = "Jwt";

    [Required]
    public string Issuer { get; set; } = "ticket-tracker-api";

    [Required]
    public string Audience { get; set; } = "ticket-tracker-web";

    /// <summary>
    /// HMAC-SHA256 key. Must be at least 32 characters (256 bits) and must come from a secret store
    /// (user-secrets, environment variable, App Service setting) — never from source control.
    /// </summary>
    [Required(ErrorMessage = "Jwt:SigningKey is not configured. See README → Configuration.")]
    [MinLength(32, ErrorMessage = "Jwt:SigningKey must be at least 32 characters long.")]
    public string SigningKey { get; set; } = string.Empty;

    [Range(5, 24 * 60)]
    public int LifetimeMinutes { get; set; } = 60;
}

/// <summary>Sign-in behaviour. Bound from the <c>Auth</c> configuration section.</summary>
public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    /// <summary>
    /// Name of the HttpOnly session cookie. The <c>__Host-</c> prefix makes browsers enforce
    /// Secure + Path=/ + no Domain, so the cookie cannot be scoped to other sub-domains.
    /// </summary>
    [Required]
    [RegularExpression("^[A-Za-z0-9_\\-]+$", ErrorMessage = "Auth:CookieName may only contain letters, digits, '_' and '-'.")]
    public string CookieName { get; set; } = "__Host-tt_session";

    /// <summary>When false, only existing accounts can sign in.</summary>
    public bool AllowRegistration { get; set; } = true;

    /// <summary>Maximum login/register attempts per client IP per minute (brute-force protection).</summary>
    [Range(1, 10_000)]
    public int AuthRequestsPerMinute { get; set; } = 10;
}
