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
    public static void MapOwnerEndpoints(this IEndpointRouteBuilder app)
    {
        var owner = app.MapGroup("/owner").RequireAuthorization();

        owner.MapGet("/venues", async (ClaimsPrincipal me, AppDbContext db, CancellationToken ct) =>
        {
            var userId = me.UserId();
            return await db.Venues.Where(v => v.OwnerId == userId).OrderBy(v => v.Name).Select(v => new
            {
                v.Id, v.Name, v.Address, v.OpensAt, v.ClosesAt,
                Courts = v.Courts.OrderBy(c => c.Name).Select(c => new
                {
                    c.Id, c.Name, c.BasePricePaisa,
                    PricingRules = c.PricingRules.OrderBy(r => r.Day).ThenBy(r => r.StartsAt)
                        .Select(r => new PricingRuleRequest(r.Day, r.StartsAt, r.EndsAt, r.PricePaisa)),
                }),
            }).ToListAsync(ct);
        });

        // Anyone with an account can list a futsal. Doing so is what makes them an owner.
        owner.MapPost("/venues", async (ClaimsPrincipal me, VenueRequest request, AppDbContext db, CancellationToken ct) =>
        {
            if (request.Problem() is { } problem) return Invalid(problem);

            var userId = me.UserId();
            var user = await db.Users.SingleAsync(u => u.Id == userId, ct);
            user.Role = UserRole.Owner;
            var venue = new Venue { OwnerId = userId, Name = "", Address = "" };
            Apply(request, venue);
            db.Venues.Add(venue);
            await db.SaveChangesAsync(ct);
            return Results.Json(new { venue.Id }, statusCode: 201);
        });

        // Bookings already made keep their time, even if they now fall outside opening hours.
        owner.MapPut("/venues/{id:guid}", async (Guid id, ClaimsPrincipal me, VenueRequest request, AppDbContext db, CancellationToken ct) =>
        {
            if (request.Problem() is { } problem) return Invalid(problem);

            var userId = me.UserId();
            var venue = await db.Venues.FirstOrDefaultAsync(v => v.Id == id && v.OwnerId == userId, ct);
            if (venue is null) return VenueNotFound();
            Apply(request, venue);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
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
            Guid id, DateOnly date, ClaimsPrincipal me, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var now = clock.GetUtcNow();
            var today = NepalTime.DateOf(now);
            if (date < today.AddYears(-1) || date > today.AddYears(1)) return Invalid("Choose a date within a year of today.");

            var userId = me.UserId();
            if (!await db.Venues.AnyAsync(v => v.Id == id && v.OwnerId == userId, ct)) return VenueNotFound();

            // Looks at the whole day rather than opening hours, so no booking is missed after hours change.
            var from = NepalTime.At(date, TimeOnly.MinValue).ToUniversalTime();
            var to = NepalTime.At(date.AddDays(1), TimeOnly.MinValue).ToUniversalTime();

            var courts = await db.Courts.Where(c => c.VenueId == id).OrderBy(c => c.Name).Select(c => new { c.Id, c.Name }).ToListAsync(ct);
            var bookings = await db.Bookings
                .Where(b => b.Court.VenueId == id && b.StartsAt >= from && b.StartsAt < to)
                .Where(b => b.Status == BookingStatus.Confirmed || (b.Status == BookingStatus.Held && b.HoldExpiresAt > now))
                .OrderBy(b => b.StartsAt)
                .Select(b => new { b.Id, b.CourtId, b.StartsAt, b.EndsAt, b.Status, b.PricePaisa, PlayerName = b.Player.Name })
                .ToListAsync(ct);

            return Results.Ok(courts.Select(c => new
            {
                c.Id, c.Name,
                Bookings = bookings.Where(b => b.CourtId == c.Id).Select(b => new
                {
                    b.Id, StartsAt = NepalTime.ToLocal(b.StartsAt), EndsAt = NepalTime.ToLocal(b.EndsAt),
                    b.Status, b.PricePaisa, b.PlayerName,
                }),
            }));
        });
    }

    private static void Apply(VenueRequest request, Venue venue)
    {
        venue.Name = request.Name!.Trim();
        venue.Address = request.Address!.Trim();
        venue.OpensAt = request.OpensAt;
        venue.ClosesAt = request.ClosesAt;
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
    private static IResult VenueNotFound() => Results.Problem("Futsal not found.", statusCode: 404);
}
