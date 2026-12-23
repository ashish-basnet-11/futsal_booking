using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Futsal.Api.Bookings;

public enum BookingError { CourtNotFound, InvalidSlot, SlotTaken, TooManyHolds }

public record BookingResult(Booking? Booking, BookingError? Error);

public record SlotView(DateTimeOffset StartsAt, DateTimeOffset EndsAt, int PricePaisa, bool Available);

public record CourtDay(Guid CourtId, List<SlotView> Slots);

public class BookingService(AppDbContext db, TimeProvider clock)
{
    public static readonly TimeSpan HoldLength = TimeSpan.FromMinutes(10);
    /// <summary>How long an owner has to accept a player who wants to pay at the futsal.</summary>
    public static readonly TimeSpan RequestLength = TimeSpan.FromHours(2);
    public const int MaxDaysAhead = 30;
    /// <summary>Stops one player from taking a whole evening without paying for it.</summary>
    public const int MaxHolds = 3;

    public bool IsBookableDate(DateOnly date)
    {
        var today = NepalTime.DateOf(clock.GetUtcNow());
        return date >= today && date <= today.AddDays(MaxDaysAhead);
    }

    /// <summary>All slots for a court on a date, or null if there's no such court or its venue isn't approved.</summary>
    public async Task<List<SlotView>?> GetSlotsAsync(Guid courtId, DateOnly date, CancellationToken ct)
    {
        var court = await LoadCourtAsync(courtId, ct);
        return court is null ? null : (await SlotsForAsync([court], date, ct))[0].Slots;
    }

    /// <summary>Every court's slots on a date, so the app can show them together with a single request.</summary>
    public async Task<List<CourtDay>> GetAllSlotsAsync(DateOnly date, CancellationToken ct)
    {
        var courts = await db.Courts.AsNoTracking()
            .Include(c => c.Venue).Include(c => c.PricingRules)
            .Where(c => c.Venue.Status == VenueStatus.Approved).ToListAsync(ct);
        return await SlotsForAsync(courts, date, ct);
    }

    private async Task<List<CourtDay>> SlotsForAsync(List<Court> courts, DateOnly date, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var from = NepalTime.At(date, TimeOnly.MinValue).ToUniversalTime();
        var to = NepalTime.At(date.AddDays(1), TimeOnly.MinValue).ToUniversalTime();
        var courtIds = courts.Select(c => c.Id).ToList();

        // An expired hold no longer blocks a slot, even before its row is marked Expired.
        var bookings = await db.Bookings
            .Where(b => courtIds.Contains(b.CourtId) && b.StartsAt < to && b.EndsAt > from)
            .Where(b => b.Status == BookingStatus.Confirmed || b.Status == BookingStatus.Blocked ||
                        (b.Status == BookingStatus.Held && b.HoldExpiresAt > now))
            .Select(b => new { b.CourtId, b.StartsAt, b.EndsAt })
            .ToListAsync(ct);
        var taken = bookings.ToLookup(b => b.CourtId);

        return courts.Select(court => new CourtDay(court.Id, SlotPlanner.SlotsFor(court, date).Select(s => new SlotView(
            s.StartsAt, s.EndsAt, s.PricePaisa,
            Available: s.StartsAt > now && !taken[court.Id].Any(t => t.StartsAt < s.EndsAt && t.EndsAt > s.StartsAt))).ToList())).ToList();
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

        await LockCourtAsync(courtId, ct);

        // Also locks the venue against changes, so a suspension can't slip in between this check and the booking.
        var open = await db.Database.SqlQuery<int>(
            $"SELECT 1 AS value FROM venues v JOIN courts c ON c.venue_id = v.id WHERE c.id = {courtId} AND v.status = 'Approved' FOR SHARE OF v")
            .ToListAsync(ct);
        if (open.Count == 0) return new(null, BookingError.CourtNotFound);

        // Read the clock again, because this request may have waited for the lock.
        now = clock.GetUtcNow();
        await ReleaseExpiredHoldsAsync(courtId, start, end, now, ct);

        // One player's requests queue here, so together they can't pass the limit.
        await db.Database.ExecuteSqlAsync($"SELECT 1 FROM users WHERE id = {playerId} FOR NO KEY UPDATE", ct);
        if (await db.Bookings.CountAsync(b => b.PlayerId == playerId && b.Status == BookingStatus.Held && b.HoldExpiresAt > now, ct) >= MaxHolds)
            return new(null, BookingError.TooManyHolds);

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

        if (!await SaveUnlessTakenAsync(ct)) return new(null, BookingError.SlotTaken);
        await tx.CommitAsync(ct);
        return new(booking, null);
    }

    /// <summary>
    /// Takes hours off sale for the owner: all of them, or none if one can't be blocked. The caller checks
    /// that the venue is theirs. An hour that has started can still be blocked, for players who walk in.
    /// </summary>
    public async Task<BookingError?> BlockAsync(Guid venueId, IEnumerable<(Guid CourtId, DateTimeOffset StartsAt)> hours, string? note, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var courts = await db.Courts.AsNoTracking().Include(c => c.Venue).Include(c => c.PricingRules)
            .Where(c => c.VenueId == venueId).ToDictionaryAsync(c => c.Id, ct);

        var slots = new List<(Guid CourtId, DateTimeOffset Start, DateTimeOffset End)>();
        foreach (var (courtId, startsAt) in hours)
        {
            if (!courts.TryGetValue(courtId, out var court)) return BookingError.CourtNotFound;
            if (startsAt < now.AddDays(-1) || startsAt > now.AddDays(MaxDaysAhead + 1)) return BookingError.InvalidSlot;

            var date = NepalTime.DateOf(startsAt);
            var slot = IsBookableDate(date) ? SlotPlanner.SlotsFor(court, date).FirstOrDefault(s => s.StartsAt == startsAt) : null;
            if (slot is null || slot.EndsAt <= now) return BookingError.InvalidSlot;
            slots.Add((courtId, slot.StartsAt.ToUniversalTime(), slot.EndsAt.ToUniversalTime()));
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Always in the same order, so two requests can't each hold a court the other one needs.
        foreach (var courtId in slots.Select(s => s.CourtId).Distinct().Order()) await LockCourtAsync(courtId, ct);

        now = clock.GetUtcNow();
        foreach (var (courtId, start, end) in slots.Distinct())
        {
            await ReleaseExpiredHoldsAsync(courtId, start, end, now, ct);
            db.Bookings.Add(new Booking
            {
                CourtId = courtId, StartsAt = start, EndsAt = end, Status = BookingStatus.Blocked, Note = note, CreatedAt = now,
            });
        }

        if (!await SaveUnlessTakenAsync(ct)) return BookingError.SlotTaken;
        await tx.CommitAsync(ct);
        return null;
    }

    /// <summary>Until the transaction ends, nobody else can change this booking or take hours on its court.</summary>
    public async Task LockForPaymentAsync(Guid courtId, Guid bookingId, CancellationToken ct)
    {
        await LockCourtAsync(courtId, ct);
        await db.Database.ExecuteSqlAsync($"SELECT 1 FROM bookings WHERE id = {bookingId} FOR UPDATE", ct);
    }

    /// <summary>
    /// Confirms a booking whose payment arrived. False if the player can't have the hour any more, so the money
    /// has to go back. Call LockForPaymentAsync first, and save afterwards.
    /// </summary>
    public async Task<bool> ConfirmPaidAsync(Booking booking, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        if (booking.EndsAt <= now) return false;
        switch (booking.Status)
        {
            case BookingStatus.Held: // Even if its time is up: while it says Held, nobody else has taken the hour.
            case BookingStatus.Confirmed when booking.PayAtVenue: // The owner accepted while the player was paying.
                break;
            case BookingStatus.Expired:
                await ReleaseExpiredHoldsAsync(booking.CourtId, booking.StartsAt, booking.EndsAt, now, ct);
                if (await db.Bookings.AnyAsync(b => b.CourtId == booking.CourtId && b.StartsAt < booking.EndsAt && b.EndsAt > booking.StartsAt
                        && (b.Status == BookingStatus.Held || b.Status == BookingStatus.Confirmed || b.Status == BookingStatus.Blocked), ct))
                    return false;
                break;
            default: // Cancelled, declined, or already paid for with another payment.
                return false;
        }
        booking.Status = BookingStatus.Confirmed;
        booking.PayAtVenue = false;
        return true;
    }

    /// <summary>
    /// Requests for the same court queue here. Without this, two simultaneous inserts can each wait on
    /// the other inside the exclusion constraint and end in a deadlock.
    /// </summary>
    private Task LockCourtAsync(Guid courtId, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"SELECT 1 FROM courts WHERE id = {courtId} FOR NO KEY UPDATE", ct);

    /// <summary>The constraint can't do this itself, because it can't look at the clock.</summary>
    private Task ReleaseExpiredHoldsAsync(Guid courtId, DateTimeOffset start, DateTimeOffset end, DateTimeOffset now, CancellationToken ct) =>
        db.Bookings
            .Where(b => b.CourtId == courtId && b.StartsAt < end && b.EndsAt > start
                        && b.Status == BookingStatus.Held && b.HoldExpiresAt <= now)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Expired), ct);

    /// <summary>False if the database refused because the hour is taken. Not committing then undoes everything.</summary>
    private async Task<bool> SaveUnlessTakenAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.ExclusionViolation })
        {
            return false;
        }
    }

    private Task<Court?> LoadCourtAsync(Guid id, CancellationToken ct) =>
        db.Courts.AsNoTracking()
            .Include(c => c.Venue)
            .Include(c => c.PricingRules)
            .FirstOrDefaultAsync(c => c.Id == id && c.Venue.Status == VenueStatus.Approved, ct);
}
