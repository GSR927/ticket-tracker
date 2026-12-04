using System.Globalization;
using System.Net.Mime;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using TicketTracker.Api.Domain;

namespace TicketTracker.Api.Auth;

/// <summary>
/// Cookie-based JWT sign-in. The token is placed in an HttpOnly, Secure, SameSite=Strict cookie, so
/// page scripts can never read it (limits the damage of XSS) and browsers never send it on
/// cross-site requests (blocks CSRF).
/// </summary>
[ApiController]
[Route("api/auth")]
[Produces(MediaTypeNames.Application.Json)]
public sealed class AuthController(
    AuthService authService,
    JwtTokenService tokenService,
    IOptions<AuthOptions> authOptions) : ControllerBase
{
    /// <summary>Creates an account and signs it in.</summary>
    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.Auth)]
    [Consumes(MediaTypeNames.Application.Json)]
    [ProducesResponseType<UserResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public async Task<ActionResult<UserResponse>> Register(RegisterRequest request, CancellationToken cancellationToken)
    {
        if (!authOptions.Value.AllowRegistration)
        {
            return Problem(statusCode: StatusCodes.Status403Forbidden, title: "Registration is disabled.");
        }

        var user = await authService.RegisterAsync(request.Email, request.Password, cancellationToken);
        if (user is null)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: "An account with this e-mail already exists.",
                detail: "Sign in instead.");
        }

        IssueSessionCookie(user);
        return Created("/api/auth/me", UserResponse.From(user));
    }

    /// <summary>Signs in with e-mail and password.</summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.Auth)]
    [Consumes(MediaTypeNames.Application.Json)]
    [ProducesResponseType<UserResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status429TooManyRequests)]
    public async Task<ActionResult<UserResponse>> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var user = await authService.ValidateCredentialsAsync(request.Email, request.Password, cancellationToken);
        if (user is null)
        {
            // Same message for "unknown e-mail" and "wrong password" so accounts cannot be enumerated.
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Invalid e-mail or password.");
        }

        IssueSessionCookie(user);
        return Ok(UserResponse.From(user));
    }

    /// <summary>Signs out by deleting the session cookie.</summary>
    [HttpPost("logout")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public IActionResult Logout()
    {
        Response.Cookies.Delete(authOptions.Value.CookieName, CreateCookieOptions(expiresAt: null));
        return NoContent();
    }

    /// <summary>Returns the signed-in user, or 401 when there is no valid session.</summary>
    [HttpGet("me")]
    [Authorize]
    [ProducesResponseType<UserResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<UserResponse>> Me(CancellationToken cancellationToken)
    {
        var subject = User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
        if (!int.TryParse(subject, NumberStyles.None, CultureInfo.InvariantCulture, out var userId))
        {
            return Unauthorized();
        }

        // The account may have been removed after the token was issued.
        var user = await authService.FindByIdAsync(userId, cancellationToken);
        if (user is null)
        {
            return Unauthorized();
        }

        return Ok(UserResponse.From(user));
    }

    private void IssueSessionCookie(User user)
    {
        var token = tokenService.CreateToken(user);
        Response.Cookies.Append(authOptions.Value.CookieName, token.Value, CreateCookieOptions(token.ExpiresAt));
    }

    private static CookieOptions CreateCookieOptions(DateTimeOffset? expiresAt) => new()
    {
        HttpOnly = true,               // invisible to JavaScript
        Secure = true,                 // only sent over HTTPS (browsers also allow http://localhost)
        SameSite = SameSiteMode.Strict, // never sent on cross-site requests
        Path = "/",
        IsEssential = true,
        Expires = expiresAt,
    };
}
