using Futsal.Api.Bookings;
using Futsal.Api.Data;

namespace Futsal.Api.Owners;

public record VenueRequest(
    string? Name, string? Address, TimeOnly OpensAt, TimeOnly ClosesAt, string? ContactPhone,
    double? Latitude = null, double? Longitude = null, int? Revision = null)
{
    /// <summary>Returns what's wrong, in words the owner can act on, or null if it's fine.</summary>
    public string? Problem()
    {
        if (string.IsNullOrWhiteSpace(Name) || Name.Trim().Length > 100) return "Enter the futsal's name.";
        if (string.IsNullOrWhiteSpace(Address) || Address.Trim().Length > 200) return "Enter the address.";
        if (!OwnerRules.IsPhone(ContactPhone)) return "Enter a phone number we can reach you on.";
        // The pin is optional, but it has to be complete, and a futsal outside Nepal is a mistake.
        if (Latitude.HasValue != Longitude.HasValue) return "Place the pin on the map again.";
        if (Latitude is { } lat && Longitude is { } lng && !OwnerRules.IsInNepal(lat, lng)) return "Place the pin inside Nepal.";
        if (!OwnerRules.IsWholeMinute(OpensAt) || !OwnerRules.IsWholeMinute(ClosesAt)) return "Use whole minutes for the opening hours.";
        // Compared as durations, because subtracting a later TimeOnly wraps around midnight.
        if (ClosesAt.ToTimeSpan() - OpensAt.ToTimeSpan() < SlotPlanner.SlotLength) return "Closing time must be at least an hour after opening time.";
        return null;
    }
}

public record PricingRuleRequest(DayOfWeek? Day, TimeOnly StartsAt, TimeOnly EndsAt, int PricePaisa);

public record CourtRequest(string? Name, int BasePricePaisa, List<PricingRuleRequest>? PricingRules)
{
    private const int MaxRules = 20;

    public List<PricingRuleRequest> Rules => PricingRules ?? [];

    public string? Problem()
    {
        if (string.IsNullOrWhiteSpace(Name) || Name.Trim().Length > 100) return "Enter the court's name.";
        if (!OwnerRules.IsPrice(BasePricePaisa)) return "Enter a standard price between Rs 1 and Rs 1,00,000.";
        if (Rules.Count > MaxRules) return $"Use at most {MaxRules} special prices.";

        foreach (var rule in Rules)
        {
            if (rule.Day is { } day && !Enum.IsDefined(day)) return "Choose a day for each special price.";
            if (!OwnerRules.IsWholeMinute(rule.StartsAt) || !OwnerRules.IsWholeMinute(rule.EndsAt)) return "Use whole minutes for special prices.";
            if (rule.StartsAt >= rule.EndsAt) return "Each special price must end after it starts.";
            if (!OwnerRules.IsPrice(rule.PricePaisa)) return "Enter each special price between Rs 1 and Rs 1,00,000.";
        }

        // Different days may overlap: a Saturday price beats an every-day one. On the same day it would be ambiguous.
        foreach (var sameDay in Rules.GroupBy(r => r.Day))
        {
            var ordered = sameDay.OrderBy(r => r.StartsAt).ToList();
            if (ordered.Zip(ordered.Skip(1)).Any(pair => pair.Second.StartsAt < pair.First.EndsAt))
                return $"Two special prices for {sameDay.Key?.ToString() ?? "every day"} overlap.";
        }

        return null;
    }
}

internal static class OwnerRules
{
    public static bool IsWholeMinute(TimeOnly time) => time.Ticks % TimeSpan.TicksPerMinute == 0;
    /// <summary>A rough box around the country, enough to catch a pin in the wrong place.</summary>
    public static bool IsInNepal(double latitude, double longitude) =>
        latitude is >= 26.3 and <= 30.5 && longitude is >= 80.0 and <= 88.3;
    public static bool IsPhone(string? phone) =>
        phone is { Length: <= 20 } && phone.Trim().TrimStart('+') is var rest &&
        rest.All(c => char.IsAsciiDigit(c) || c is ' ' or '-') && rest.Count(char.IsAsciiDigit) is >= 7 and <= 15;
    public static bool IsPrice(int paisa) => paisa is >= 100 and <= 100_000_00;
}
