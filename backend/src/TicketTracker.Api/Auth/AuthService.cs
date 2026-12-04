using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using TicketTracker.Api.Data;
using TicketTracker.Api.Domain;

namespace TicketTracker.Api.Auth;

/// <summary>Account registration and credential checks. Passwords are only ever stored as salted PBKDF2 hashes.</summary>
public sealed class AuthService(
    AppDbContext db,
    IPasswordHasher<User> passwordHasher,
    TimeProvider clock,
    ILogger<AuthService> logger)
{
    // A real hash of a random password. When the e-mail is unknown we still verify against this,
    // so "unknown user" and "wrong password" take the same time and cannot be told apart by timing.
    private static readonly User DummyUser = new() { Email = string.Empty, PasswordHash = string.Empty };
    private static readonly string DummyPasswordHash =
        new PasswordHasher<User>().HashPassword(DummyUser, Guid.NewGuid().ToString("N"));

    public static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();

    /// <returns>The new user, or <c>null</c> when the e-mail is already registered.</returns>
    public async Task<User?> RegisterAsync(string email, string password, CancellationToken cancellationToken)
    {
        var normalizedEmail = NormalizeEmail(email);
        if (await db.Users.AnyAsync(u => u.Email == normalizedEmail, cancellationToken))
        {
            return null;
        }

        var user = new User
        {
            Email = normalizedEmail,
            PasswordHash = string.Empty,
            CreatedAt = clock.GetUtcNow(),
        };
        user.PasswordHash = passwordHasher.HashPassword(user, password);

        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (IsUniqueKeyViolation(ex))
        {
            // Two sign-ups with the same e-mail raced each other; the unique index kept the data correct.
            return null;
        }

        logger.LogInformation("Registered user {UserId}", user.Id);
        return user;
    }

    /// <returns>The user when the credentials are valid, otherwise <c>null</c>.</returns>
    public async Task<User?> ValidateCredentialsAsync(string email, string password, CancellationToken cancellationToken)
    {
        var normalizedEmail = NormalizeEmail(email);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == normalizedEmail, cancellationToken);

        if (user is null)
        {
            passwordHasher.VerifyHashedPassword(DummyUser, DummyPasswordHash, password);
            return null;
        }

        var result = passwordHasher.VerifyHashedPassword(user, user.PasswordHash, password);
        if (result == PasswordVerificationResult.Failed)
        {
            logger.LogInformation("Failed sign-in for user {UserId}", user.Id);
            return null;
        }

        if (result == PasswordVerificationResult.SuccessRehashNeeded)
        {
            // The hashing algorithm/iteration count was upgraded since this password was stored.
            user.PasswordHash = passwordHasher.HashPassword(user, password);
            await db.SaveChangesAsync(cancellationToken);
        }

        return user;
    }

    public Task<User?> FindByIdAsync(int id, CancellationToken cancellationToken) =>
        db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id, cancellationToken);

    private static bool IsUniqueKeyViolation(DbUpdateException exception) =>
        exception.InnerException is SqlException { Number: 2601 or 2627 };
}
