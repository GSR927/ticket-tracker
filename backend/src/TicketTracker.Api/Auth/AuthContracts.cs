using System.ComponentModel.DataAnnotations;
using TicketTracker.Api.Domain;

namespace TicketTracker.Api.Auth;

public sealed class RegisterRequest
{
    [Required(ErrorMessage = "E-mail is required.")]
    [EmailAddress(ErrorMessage = "E-mail is not a valid address.")]
    [MaxLength(User.EmailMaxLength, ErrorMessage = "E-mail must be at most 256 characters.")]
    public string Email { get; set; } = string.Empty;

    /// <summary>8–128 characters. Long passphrases are encouraged.</summary>
    [Required(ErrorMessage = "Password is required.")]
    [MinLength(8, ErrorMessage = "Password must be at least 8 characters.")]
    [MaxLength(128, ErrorMessage = "Password must be at most 128 characters.")]
    public string Password { get; set; } = string.Empty;
}

public sealed class LoginRequest
{
    [Required(ErrorMessage = "E-mail is required.")]
    [MaxLength(User.EmailMaxLength, ErrorMessage = "E-mail must be at most 256 characters.")]
    public string Email { get; set; } = string.Empty;

    // The upper bound stops attackers from sending megabyte-long passwords to burn CPU in the hasher.
    [Required(ErrorMessage = "Password is required.")]
    [MaxLength(128, ErrorMessage = "Password must be at most 128 characters.")]
    public string Password { get; set; } = string.Empty;
}

public sealed record UserResponse(int Id, string Email)
{
    public static UserResponse From(User user) => new(user.Id, user.Email);
}
