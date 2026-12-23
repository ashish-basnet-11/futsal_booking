namespace Futsal.Api.Owners;

public record BlockedHour(Guid CourtId, DateTimeOffset StartsAt);

/// <summary>Hours sold outside the app, or closed. The note is only for the owner, such as who called.</summary>
public record BlockRequest(List<BlockedHour>? Hours, string? Note)
{
    private const int MaxHours = 200;

    public string? Problem()
    {
        if (Hours is not { Count: > 0 }) return "Choose at least one hour.";
        if (Hours.Count > MaxHours) return $"Block at most {MaxHours} hours at a time.";
        if (Note?.Trim().Length > 100) return "Keep the note under 100 characters.";
        return null;
    }
}
