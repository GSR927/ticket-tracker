namespace TicketTracker.Api.Tests.Infrastructure;

/// <summary>A controllable clock so timestamps in tests are exact and repeatable.</summary>
public sealed class FakeClock(DateTimeOffset start) : TimeProvider
{
    public DateTimeOffset Now { get; private set; } = start;

    public void Advance(TimeSpan by) => Now += by;

    public override DateTimeOffset GetUtcNow() => Now;
}
