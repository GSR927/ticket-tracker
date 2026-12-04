using System.Diagnostics.CodeAnalysis;

namespace TicketTracker.Api.Tickets;

/// <summary>Converts SQL Server <c>rowversion</c> values (8 bytes) to and from the opaque API <c>version</c> string.</summary>
public static class RowVersionCodec
{
    private const int RowVersionLength = 8;

    public static string Encode(byte[] rowVersion) => Convert.ToBase64String(rowVersion);

    public static bool TryDecode(string? value, [NotNullWhen(true)] out byte[]? rowVersion)
    {
        rowVersion = null;
        if (string.IsNullOrWhiteSpace(value))
        {
            return false;
        }

        var buffer = new byte[RowVersionLength];
        if (!Convert.TryFromBase64String(value, buffer, out var written) || written != RowVersionLength)
        {
            return false;
        }

        rowVersion = buffer;
        return true;
    }
}
