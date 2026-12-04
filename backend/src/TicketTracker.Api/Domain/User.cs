namespace TicketTracker.Api.Domain;

/// <summary>A support agent who can sign in and edit tickets.</summary>
public sealed class User
{
    public const int EmailMaxLength = 256;
    public const int PasswordHashMaxLength = 512;

    public int Id { get; set; }

    /// <summary>Stored trimmed and lower-cased so uniqueness is case-insensitive.</summary>
    public required string Email { get; set; }

    /// <summary>PBKDF2 hash produced by ASP.NET Core's <c>PasswordHasher</c>. The password itself is never stored.</summary>
    public required string PasswordHash { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
