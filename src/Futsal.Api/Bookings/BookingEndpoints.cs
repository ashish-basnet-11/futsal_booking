using System.Security.Claims;
using Futsal.Api.Auth;
using Futsal.Api.Data;
using Futsal.Api.Owners;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Bookings;

public record CreateBookingRequest(Guid CourtId, DateTimeOffset StartsAt);

public record PayAtVenueRequest(string? Phone);

public record BookingView(
    Guid Id, Guid CourtId, string CourtName, string VenueName, DateTimeOffset StartsAt, DateTimeOffset EndsAt,
    BookingStatus Status, DateTimeOffset? HoldExpiresAt, int PricePaisa, bool PayAtVenue, bool RefundDue,
    double? Latitude, double? Longitude)
{
    /// <summary>The booking's Court and Venue must already be loaded.</summary>
    public static BookingView From(Booking b, DateTimeOffset now, bool refundDue = false) => new(
        b.Id, b.CourtId, b.Court.Name, b.Court.Venue.Name, NepalTime.ToLocal(b.StartsAt), NepalTime.ToLocal(b.EndsAt),
        b.Status == BookingStatus.Held && b.HoldExpiresAt <= now ? BookingStatus.Expired : b.Status,
        b.HoldExpiresAt is { } hold ? NepalTime.ToLocal(hold) : null,
        b.PricePaisa, b.PayAtVenue, refundDue,
        b.Court.Venue.Latitude, b.Court.Venue.Longitude);
}

public static class BookingEndpoints
{
    public static void MapBookingEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/venues", async (AppDbContext db, CancellationToken ct) =>
            await db.Venues.Where(v => v.Status == VenueStatus.Approved && v.Courts.Any()).OrderBy(v => v.Name).Select(v => new
            {
                v.Id, v.Name, v.Address, v.Latitude, v.Longitude, v.OpensAt, v.ClosesAt,
                PhotoIds = v.Photos.OrderBy(p => p.Position).Select(p => p.Id),
                Courts = v.Courts.OrderBy(c => c.Name).Select(c => new { c.Id, c.Name, c.BasePricePaisa }),
            }).ToListAsync(ct));

        app.MapGet("/courts/{courtId:guid}/slots", async (Guid courtId, DateOnly date, BookingService bookings, CancellationToken ct) =>
        {
            if (!bookings.IsBookableDate(date)) return DateOutOfRange();

            return await bookings.GetSlotsAsync(courtId, date, ct) is { } slots
                ? Results.Ok(slots)
                : Results.Problem("Court not found.", statusCode: 404);
        });

        app.MapGet("/slots", async (DateOnly date, BookingService bookings, CancellationToken ct) =>
            bookings.IsBookableDate(date) ? Results.Ok(await bookings.GetAllSlotsAsync(date, ct)) : DateOutOfRange());

        // Who is booking always comes from the login, never from the request itself.
        app.MapPost("/bookings", async (
            ClaimsPrincipal me, CreateBookingRequest request,
            BookingService bookings, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var result = await bookings.HoldAsync(request.CourtId, me.UserId(), request.StartsAt, ct);
            if (result.Booking is { } held)
                await db.Entry(held).Reference(b => b.Court).Query().Include(c => c.Venue).LoadAsync(ct);

            return result.Error switch
            {
                null => Results.Json(BookingView.From(result.Booking!, clock.GetUtcNow()), statusCode: 201),
                BookingError.CourtNotFound => Results.Problem("Court not found.", statusCode: 404),
                BookingError.InvalidSlot => Results.Problem("That isn't a bookable slot.", statusCode: 400),
                BookingError.TooManyHolds => Results.Problem($"You already have {BookingService.MaxHolds} hours waiting. Finish or cancel one in My bookings first.", statusCode: 409),
                _ => Results.Problem("Someone else just took that slot.", statusCode: 409),
            };
        }).RequireAuthorization();

        app.MapGet("/bookings/mine", async (
            ClaimsPrincipal me, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var userId = me.UserId();
            var mine = await db.Bookings.AsNoTracking()
                .Include(b => b.Court).ThenInclude(c => c.Venue)
                .Where(b => b.PlayerId == userId).OrderByDescending(b => b.StartsAt).ToListAsync(ct);
            var refunds = await db.Payments.Where(p => p.Booking.PlayerId == userId && p.Status == PaymentStatus.RefundDue)
                .Select(p => p.BookingId).ToListAsync(ct);
            return mine.Select(b => BookingView.From(b, clock.GetUtcNow(), refunds.Contains(b.Id)));
        }).RequireAuthorization();

        // Keeps the hour while the owner decides. The phone number is for the owner, so it's asked for only now.
        app.MapPost("/bookings/{id:guid}/pay-at-futsal", async (
            Guid id, ClaimsPrincipal me, PayAtVenueRequest request, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            if (!OwnerRules.IsPhone(request.Phone)) return Results.Problem("Enter a phone number the futsal can reach you on.", statusCode: 400);

            var userId = me.UserId();
            var now = clock.GetUtcNow();
            var answerBy = now + BookingService.RequestLength;
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var asked = await db.Bookings
                .Where(b => b.Id == id && b.PlayerId == userId && b.Status == BookingStatus.Held && b.HoldExpiresAt > now && !b.PayAtVenue)
                .ExecuteUpdateAsync(s => s.SetProperty(b => b.PayAtVenue, true)
                    .SetProperty(b => b.HoldExpiresAt, b => b.StartsAt < answerBy ? b.StartsAt : answerBy), ct);
            if (asked == 0)
                return await db.Bookings.AnyAsync(b => b.Id == id && b.PlayerId == userId, ct)
                    ? Results.Problem("This hold ran out, or you already asked.", statusCode: 409)
                    : Results.Problem("Booking not found.", statusCode: 404);

            var phone = request.Phone!.Trim();
            await db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.Phone, phone), ct);
            await tx.CommitAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization();

        // Only for holds. Giving up a paid booking means a refund, so it needs its own rules.
        app.MapPost("/bookings/{id:guid}/cancel", async (
            Guid id, ClaimsPrincipal me, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var userId = me.UserId();
            var now = clock.GetUtcNow();
            // One statement that checks and changes together, so a hold that was just paid for can't be cancelled.
            var cancelled = await db.Bookings
                .Where(b => b.Id == id && b.PlayerId == userId && b.Status == BookingStatus.Held && b.HoldExpiresAt > now)
                .ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Cancelled), ct);
            if (cancelled == 1) return Results.NoContent();

            var status = await db.Bookings.Where(b => b.Id == id && b.PlayerId == userId)
                .Select(b => (BookingStatus?)b.Status).FirstOrDefaultAsync(ct);
            return status switch
            {
                null => Results.Problem("Booking not found.", statusCode: 404),
                BookingStatus.Cancelled => Results.NoContent(), // Pressed twice.
                BookingStatus.Declined => Results.Problem("The futsal already declined this booking.", statusCode: 409),
                BookingStatus.Confirmed => Results.Problem("This booking is confirmed, so it can't be cancelled here.", statusCode: 409),
                _ => Results.Problem("This hold already ran out, so there's nothing to cancel.", statusCode: 409),
            };
        }).RequireAuthorization();
    }

    private static IResult DateOutOfRange() =>
        Results.Problem($"Choose a date from today up to {BookingService.MaxDaysAhead} days ahead.", statusCode: 400);
}
