using System.Security.Claims;
using Futsal.Api.Auth;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Futsal.Api.Owners;

/// <summary>
/// What a futsal owner can see and change. Every query here is limited to venues the logged-in user
/// owns. Someone else's venue answers "not found", the same as one that doesn't exist.
/// </summary>
public static class OwnerEndpoints
{
    // Stops one account from filling the review list.
    private const int MaxUnapproved = 5;
    private const double MaxPinMoveMetres = 200;

    public static void MapOwnerEndpoints(this IEndpointRouteBuilder app)
    {
        var owner = app.MapGroup("/owner").RequireAuthorization();

        owner.MapGet("/venues", async (ClaimsPrincipal me, AppDbContext db, CancellationToken ct) =>
        {
            var userId = me.UserId();
            return await db.Venues.Where(v => v.OwnerId == userId).OrderBy(v => v.Name).Select(v => new
            {
                v.Id, v.Name, v.Address, v.ContactPhone, v.Status, v.StatusReason, v.Revision, v.Latitude, v.Longitude, v.OpensAt, v.ClosesAt,
                PhotoIds = v.Photos.OrderBy(p => p.Position).Select(p => p.Id),
                Courts = v.Courts.OrderBy(c => c.Name).Select(c => new
                {
                    c.Id, c.Name, c.BasePricePaisa,
                    PricingRules = c.PricingRules.OrderBy(r => r.Day).ThenBy(r => r.StartsAt)
                        .Select(r => new PricingRuleRequest(r.Day, r.StartsAt, r.EndsAt, r.PricePaisa)),
                }),
            }).ToListAsync(ct);
        });

        // Anyone with an account can list a futsal, which makes them an owner. Players only see it once an admin approves it.
        owner.MapPost("/venues", async (ClaimsPrincipal me, VenueRequest request, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            if (request.Problem() is { } problem) return Invalid(problem);

            var userId = me.UserId();
            if (await db.Venues.CountAsync(v => v.OwnerId == userId && (v.Status == VenueStatus.Pending || v.Status == VenueStatus.Rejected), ct) >= MaxUnapproved)
                return Invalid($"You already have {MaxUnapproved} futsals that aren't approved. Wait for those first.");

            var user = await db.Users.SingleAsync(u => u.Id == userId, ct);
            user.Role = UserRole.Owner;
            var venue = new Venue { OwnerId = userId, Name = "", Address = "", SubmittedAt = clock.GetUtcNow() };
            Apply(request, venue);
            db.Venues.Add(venue);
            await db.SaveChangesAsync(ct);
            return Results.Json(new { venue.Id }, statusCode: 201);
        });

        // Bookings already made keep their time, even if they now fall outside opening hours.
        // Changing what was approved hides the venue again until the new details are approved.
        owner.MapPut("/venues/{id:guid}", async (Guid id, ClaimsPrincipal me, VenueRequest request, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            if (request.Problem() is { } problem) return Invalid(problem);

            var userId = me.UserId();
            var venue = await db.Venues.FirstOrDefaultAsync(v => v.Id == id && v.OwnerId == userId, ct);
            if (venue is null) return VenueNotFound();
            // An admin may have placed the pin while the owner had the form open. Saving must not undo that.
            if (request.Revision is { } seen && seen != venue.Revision) return Changed();
            Apply(request, venue);
            venue.Revision++;
            if (venue.Status == VenueStatus.Rejected || (venue.Status == VenueStatus.Approved && await DiffersFromApprovedAsync(venue, db, ct)))
                (venue.Status, venue.StatusReason, venue.SubmittedAt) = (VenueStatus.Pending, null, clock.GetUtcNow());

            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                return Changed();
            }
            return Results.Ok(new { venue.Status });
        });

        owner.MapPost("/venues/{id:guid}/courts", async (Guid id, ClaimsPrincipal me, CourtRequest request, AppDbContext db, CancellationToken ct) =>
        {
            if (request.Problem() is { } problem) return Invalid(problem);

            var userId = me.UserId();
            if (!await db.Venues.AnyAsync(v => v.Id == id && v.OwnerId == userId, ct)) return VenueNotFound();

            var court = new Court { VenueId = id, Name = request.Name!.Trim(), BasePricePaisa = request.BasePricePaisa };
            court.PricingRules.AddRange(request.Rules.Select(ToRule));
            db.Courts.Add(court);
            return await SaveCourtAsync(db, ct) ?? Results.Json(new { court.Id }, statusCode: 201);
        });

        // New prices only affect new bookings, because each booking keeps its own copy of the price.
        owner.MapPut("/courts/{id:guid}", async (Guid id, ClaimsPrincipal me, CourtRequest request, AppDbContext db, CancellationToken ct) =>
        {
            if (request.Problem() is { } problem) return Invalid(problem);

            var userId = me.UserId();
            var court = await db.Courts.FirstOrDefaultAsync(c => c.Id == id && c.Venue.OwnerId == userId, ct);
            if (court is null) return Results.Problem("Court not found.", statusCode: 404);

            // The special prices are replaced as a set. The transaction means players never see it half done.
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await db.PricingRules.Where(r => r.CourtId == id).ExecuteDeleteAsync(ct);
            court.Name = request.Name!.Trim();
            court.BasePricePaisa = request.BasePricePaisa;
            db.PricingRules.AddRange(request.Rules.Select(r => { var rule = ToRule(r); rule.CourtId = id; return rule; }));

            if (await SaveCourtAsync(db, ct) is { } failed) return failed; // Leaving rolls everything back.
            await tx.CommitAsync(ct);
            return Results.NoContent();
        });

        owner.MapGet("/venues/{id:guid}/schedule", async (
            Guid id, DateOnly date, ClaimsPrincipal me, BookingService service, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var now = clock.GetUtcNow();
            var today = NepalTime.DateOf(now);
            if (date < today.AddYears(-1) || date > today.AddYears(1)) return Invalid("Choose a date within a year of today.");

            var userId = me.UserId();
            if (!await db.Venues.AnyAsync(v => v.Id == id && v.OwnerId == userId, ct)) return VenueNotFound();

            // Looks at the whole day rather than opening hours, so no booking is missed after hours change.
            var from = NepalTime.At(date, TimeOnly.MinValue).ToUniversalTime();
            var to = NepalTime.At(date.AddDays(1), TimeOnly.MinValue).ToUniversalTime();

            var courts = await db.Courts.AsNoTracking().Include(c => c.Venue).Include(c => c.PricingRules)
                .Where(c => c.VenueId == id).OrderBy(c => c.Name).ToListAsync(ct);
            var bookings = await db.Bookings
                .Where(b => b.Court.VenueId == id && b.StartsAt >= from && b.StartsAt < to)
                .Where(b => b.Status == BookingStatus.Confirmed || b.Status == BookingStatus.Blocked || (b.Status == BookingStatus.Held && b.HoldExpiresAt > now))
                .OrderBy(b => b.StartsAt)
                .Select(b => new
                {
                    b.Id, b.CourtId, b.StartsAt, b.EndsAt, b.Status, b.PricePaisa, b.Note, b.PayAtVenue,
                    PlayerName = b.Player != null ? b.Player.Name : null, PlayerPhone = b.PayAtVenue ? b.Player!.Phone : null })
                .ToListAsync(ct);

            return Results.Ok(courts.Select(c => new
            {
                c.Id, c.Name,
                Bookings = bookings.Where(b => b.CourtId == c.Id).Select(b => new
                {
                    b.Id, StartsAt = NepalTime.ToLocal(b.StartsAt), EndsAt = NepalTime.ToLocal(b.EndsAt),
                    b.Status, b.PricePaisa, b.PlayerName, b.PlayerPhone, b.PayAtVenue, b.Note,
                }),
                // The hours that can still be blocked.
                FreeSlots = !service.IsBookableDate(date) ? [] : SlotPlanner.SlotsFor(c, date)
                    .Where(s => s.EndsAt > now && !bookings.Any(b => b.CourtId == c.Id && b.StartsAt < s.EndsAt && b.EndsAt > s.StartsAt)),
            }));
        });

        // Players who want to pay at the futsal, soonest deadline first.
        owner.MapGet("/requests", async (ClaimsPrincipal me, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var userId = me.UserId();
            var now = clock.GetUtcNow();
            return (await db.Bookings
                .Where(b => b.Court.Venue.OwnerId == userId && b.Status == BookingStatus.Held && b.PayAtVenue && b.HoldExpiresAt > now)
                .OrderBy(b => b.HoldExpiresAt).Select(b => new
                {
                    b.Id, VenueName = b.Court.Venue.Name, CourtName = b.Court.Name, b.StartsAt, b.EndsAt, b.PricePaisa, b.HoldExpiresAt,
                    PlayerName = b.Player!.Name, PlayerPhone = b.Player.Phone,
                }).ToListAsync(ct)).Select(b => new
                {
                    b.Id, b.VenueName, b.CourtName, StartsAt = NepalTime.ToLocal(b.StartsAt), EndsAt = NepalTime.ToLocal(b.EndsAt), b.PricePaisa,
                    AnswerBy = NepalTime.ToLocal(b.HoldExpiresAt!.Value), b.PlayerName, b.PlayerPhone,
                });
        });

        owner.MapPost("/bookings/{id:guid}/accept", async (Guid id, ClaimsPrincipal me, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var userId = me.UserId();
            var now = clock.GetUtcNow();
            return await db.Bookings
                .Where(b => b.Id == id && b.Court.Venue.OwnerId == userId && b.Status == BookingStatus.Held && b.PayAtVenue && b.HoldExpiresAt > now)
                .ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Confirmed), ct) == 1 ? Results.NoContent() : RequestGone();
        });

        // Also for a player who calls to say they aren't coming. Bookings paid online can't be undone here, because money has to go back.
        owner.MapPost("/bookings/{id:guid}/decline", async (Guid id, ClaimsPrincipal me, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var userId = me.UserId();
            var now = clock.GetUtcNow();
            return await db.Bookings
                .Where(b => b.Id == id && b.Court.Venue.OwnerId == userId && b.PayAtVenue && b.EndsAt > now
                    && (b.Status == BookingStatus.Confirmed || (b.Status == BookingStatus.Held && b.HoldExpiresAt > now)))
                .ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Declined), ct) == 1 ? Results.NoContent() : RequestGone();
        });

        owner.MapPost("/venues/{id:guid}/blocks", async (
            Guid id, ClaimsPrincipal me, BlockRequest request, BookingService bookings, AppDbContext db, CancellationToken ct) =>
        {
            if (request.Problem() is { } problem) return Invalid(problem);

            var userId = me.UserId();
            if (!await db.Venues.AnyAsync(v => v.Id == id && v.OwnerId == userId, ct)) return VenueNotFound();

            var note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
            return await bookings.BlockAsync(id, request.Hours!.Select(h => (h.CourtId, h.StartsAt)), note, ct) switch
            {
                null => Results.StatusCode(201),
                BookingError.CourtNotFound => Results.Problem("Court not found.", statusCode: 404),
                BookingError.InvalidSlot => Invalid("One of those hours is over, or the futsal is closed then."),
                _ => Results.Problem("One of those hours was just taken, so nothing was blocked. Check the day and try again.", statusCode: 409),
            };
        });

        owner.MapDelete("/blocks/{id:guid}", async (Guid id, ClaimsPrincipal me, AppDbContext db, CancellationToken ct) =>
        {
            var userId = me.UserId();
            var opened = await db.Bookings
                .Where(b => b.Id == id && b.Status == BookingStatus.Blocked && b.Court.Venue.OwnerId == userId).ExecuteDeleteAsync(ct);
            return opened == 0 ? Results.Problem("That hour isn't blocked any more.", statusCode: 404) : Results.NoContent();
        });
    }

    private static void Apply(VenueRequest request, Venue venue)
    {
        venue.Name = request.Name!.Trim();
        venue.Address = request.Address!.Trim();
        venue.ContactPhone = request.ContactPhone!.Trim();
        venue.Latitude = request.Latitude;
        venue.Longitude = request.Longitude;
        venue.OpensAt = request.OpensAt;
        venue.ClosesAt = request.ClosesAt;
    }

    /// <summary>
    /// Compared with what was last approved, not with the last save, so many small changes add up.
    /// Nudging the pin is fine.
    /// </summary>
    private static async Task<bool> DiffersFromApprovedAsync(Venue venue, AppDbContext db, CancellationToken ct)
    {
        var approved = await db.VenueReviews.AsNoTracking()
            .Where(r => r.VenueId == venue.Id && r.Decision == VenueStatus.Approved)
            .OrderByDescending(r => r.CreatedAt).FirstOrDefaultAsync(ct);
        if (approved is null) return true;

        var samePlace = (approved.Latitude, venue.Latitude) switch
        {
            (null, null) => true,
            (null, _) or (_, null) => false,
            _ => Geo.Metres(approved.Latitude!.Value, approved.Longitude!.Value, venue.Latitude!.Value, venue.Longitude!.Value) <= MaxPinMoveMetres,
        };
        return !samePlace
            || !string.Equals(approved.Name, venue.Name, StringComparison.OrdinalIgnoreCase)
            || !string.Equals(approved.Address, venue.Address, StringComparison.OrdinalIgnoreCase);
    }

    private static PricingRule ToRule(PricingRuleRequest r) =>
        new() { Day = r.Day, StartsAt = r.StartsAt, EndsAt = r.EndsAt, PricePaisa = r.PricePaisa };

    /// <summary>Saves, and returns an error only if the court's name is already used at this venue.</summary>
    private static async Task<IResult?> SaveCourtAsync(AppDbContext db, CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "ix_courts_venue_id_name" })
        {
            return Results.Problem("This futsal already has a court with that name.", statusCode: 409);
        }
    }

    private static IResult Invalid(string message) => Results.Problem(message, statusCode: 400);
    private static IResult Changed() =>
        Results.Problem("This futsal was changed or reviewed while you had it open. Go back, open it again, then make your change.", statusCode: 409);
    private static IResult RequestGone() =>
        Results.Problem("This changed in the meantime. The player cancelled or paid online, or the time to answer ran out.", statusCode: 409);
    private static IResult VenueNotFound() => Results.Problem("Futsal not found.", statusCode: 404);
}
