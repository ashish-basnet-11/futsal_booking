using Futsal.Api.Data;

namespace Futsal.Api.Bookings;

public record PlannedSlot(DateTimeOffset StartsAt, DateTimeOffset EndsAt, int PricePaisa);

/// <summary>Works out which slots a court offers on a day, and their prices. No database access.</summary>
public static class SlotPlanner
{
    public static readonly TimeSpan SlotLength = TimeSpan.FromHours(1);

    public static List<PlannedSlot> SlotsFor(Court court, DateOnly date)
    {
        var slots = new List<PlannedSlot>();
        var closes = NepalTime.At(date, court.Venue.ClosesAt);

        for (var start = NepalTime.At(date, court.Venue.OpensAt); start + SlotLength <= closes; start += SlotLength)
            slots.Add(new PlannedSlot(start, start + SlotLength, PriceFor(court, date.DayOfWeek, TimeOnly.FromDateTime(start.DateTime))));

        return slots;
    }

    // A rule for a specific day beats an every-day rule. After that, the later-starting rule wins.
    private static int PriceFor(Court court, DayOfWeek day, TimeOnly start) =>
        court.PricingRules
            .Where(r => (r.Day is null || r.Day == day) && r.StartsAt <= start && start < r.EndsAt)
            .OrderByDescending(r => r.Day is not null)
            .ThenByDescending(r => r.StartsAt)
            .Select(r => (int?)r.PricePaisa)
            .FirstOrDefault() ?? court.BasePricePaisa;
}
