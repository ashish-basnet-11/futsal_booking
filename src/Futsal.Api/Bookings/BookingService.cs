using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Futsal.Api.Bookings;

public enum BookingError { CourtNotFound, InvalidSlot, SlotTaken }

public record BookingResult(Booking? Booking, BookingError? Error);

public record SlotView(DateTimeOffset StartsAt, DateTimeOffset EndsAt, int PricePaisa, bool Available);

public class BookingService(AppDbContext db, TimeProvider clock)
{
    public static readonly TimeSpan HoldLength = TimeSpan.FromMinutes(10);
    public const int MaxDaysAhead = 30;

    public bool IsBookableDate(DateOnly date)
    {
        var today = NepalTime.DateOf(clock.GetUtcNow());
        return date >= today && date <= today.AddDays(MaxDaysAhead);
    }

    /// <summary>All slots for a court on a date, or null if the court doesn't exist.</summary>
    public async Task<List<SlotView>?> GetSlotsAsync(Guid courtId, DateOnly date, CancellationToken ct)
    {
        var court = await LoadCourtAsync(courtId, ct);
        if (court is null) return null;

        var slots = SlotPlanner.SlotsFor(court, date);
        if (slots.Count == 0) return [];

        var now = clock.GetUtcNow();
        var from = slots[0].StartsAt.ToUniversalTime();
        var to = slots[^1].EndsAt.ToUniversalTime();

        // An expired hold no longer blocks a slot, even before its row is marked Expired.
        var taken = await db.Bookings
            .Where(b => b.CourtId == courtId && b.StartsAt < to && b.EndsAt > from)
            .Where(b => b.Status == BookingStatus.Confirmed ||
                        (b.Status == BookingStatus.Held && b.HoldExpiresAt > now))
            .Select(b => new { b.StartsAt, b.EndsAt })
            .ToListAsync(ct);

        return slots.Select(s => new SlotView(
            s.StartsAt, s.EndsAt, s.PricePaisa,
            Available: s.StartsAt > now && !taken.Any(t => t.StartsAt < s.EndsAt && t.EndsAt > s.StartsAt))).ToList();
    }

    /// <summary>Holds a slot for a player while they pay.</summary>
    public async Task<BookingResult> HoldAsync(Guid courtId, Guid playerId, DateTimeOffset startsAt, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        if (startsAt <= now || startsAt > now.AddDays(MaxDaysAhead + 1))
            return new(null, BookingError.InvalidSlot);

        var date = NepalTime.DateOf(startsAt);
        if (!IsBookableDate(date)) return new(null, BookingError.InvalidSlot);

        var court = await LoadCourtAsync(courtId, ct);
        if (court is null) return new(null, BookingError.CourtNotFound);

        // The client only sends a start time. End time and price always come from the server.
        var slot = SlotPlanner.SlotsFor(court, date).FirstOrDefault(s => s.StartsAt == startsAt);
        if (slot is null) return new(null, BookingError.InvalidSlot);

        var start = slot.StartsAt.ToUniversalTime();
        var end = slot.EndsAt.ToUniversalTime();

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        // Requests for the same court queue here. Without this, two simultaneous inserts can
        // each wait on the other inside the exclusion constraint and end in a deadlock.
        await db.Database.ExecuteSqlAsync($"SELECT 1 FROM courts WHERE id = {courtId} FOR NO KEY UPDATE", ct);

        // Release unpaid holds on this slot. The constraint can't do it: it can't look at the clock.
        // Read the clock again, because this request may have waited for the lock.
        now = clock.GetUtcNow();
        await db.Bookings
            .Where(b => b.CourtId == courtId && b.StartsAt < end && b.EndsAt > start
                        && b.Status == BookingStatus.Held && b.HoldExpiresAt <= now)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Expired), ct);

        var booking = new Booking
        {
            CourtId = courtId,
            PlayerId = playerId,
            StartsAt = start,
            EndsAt = end,
            Status = BookingStatus.Held,
            HoldExpiresAt = now + HoldLength,
            PricePaisa = slot.PricePaisa,
            CreatedAt = now,
        };
        db.Bookings.Add(booking);

        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.ExclusionViolation })
        {
            return new(null, BookingError.SlotTaken); // Leaving the method rolls the transaction back.
        }

        await tx.CommitAsync(ct);
        return new(booking, null);
    }

    private Task<Court?> LoadCourtAsync(Guid id, CancellationToken ct) =>
        db.Courts.AsNoTracking()
            .Include(c => c.Venue)
            .Include(c => c.PricingRules)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
}
