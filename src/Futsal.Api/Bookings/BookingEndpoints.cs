using System.Security.Claims;
using Futsal.Api.Auth;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Bookings;

public record CreateBookingRequest(Guid CourtId, DateTimeOffset StartsAt);

public record BookingView(
    Guid Id, Guid CourtId, string CourtName, string VenueName, DateTimeOffset StartsAt, DateTimeOffset EndsAt,
    BookingStatus Status, DateTimeOffset? HoldExpiresAt, int PricePaisa)
{
    /// <summary>The booking's Court and Venue must already be loaded.</summary>
    public static BookingView From(Booking b, DateTimeOffset now) => new(
        b.Id, b.CourtId, b.Court.Name, b.Court.Venue.Name, NepalTime.ToLocal(b.StartsAt), NepalTime.ToLocal(b.EndsAt),
        b.Status == BookingStatus.Held && b.HoldExpiresAt <= now ? BookingStatus.Expired : b.Status,
        b.HoldExpiresAt is { } hold ? NepalTime.ToLocal(hold) : null,
        b.PricePaisa);
}

public static class BookingEndpoints
{
    public static void MapBookingEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/venues", async (AppDbContext db, CancellationToken ct) =>
            await db.Venues.Where(v => v.Status == VenueStatus.Approved && v.Courts.Any()).OrderBy(v => v.Name).Select(v => new
            {
                v.Id, v.Name, v.Address, v.Latitude, v.Longitude, v.OpensAt, v.ClosesAt,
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
            return mine.Select(b => BookingView.From(b, clock.GetUtcNow()));
        }).RequireAuthorization();
    }

    private static IResult DateOutOfRange() =>
        Results.Problem($"Choose a date from today up to {BookingService.MaxDaysAhead} days ahead.", statusCode: 400);
}
