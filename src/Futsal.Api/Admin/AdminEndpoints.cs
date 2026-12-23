using System.Security.Claims;
using Futsal.Api.Auth;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Futsal.Api.Owners;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Admin;

/// <summary>Revision is the one the admin was looking at, so they can't approve details they haven't seen.</summary>
public record ReviewRequest(VenueStatus Decision, string? Reason, string? Note, int Revision);

public record PinRequest(double Latitude, double Longitude, int Revision);

/// <summary>Where admins check that a futsal is real, and run by the person who listed it, before players see it.</summary>
public static class AdminEndpoints
{
    public const string Policy = "admin";
    private const int MaxText = 1000;
    private const double NearbyMetres = 150;

    public static void MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/admin").RequireAuthorization(Policy);

        // Longest wait first.
        admin.MapGet("/venues", async (VenueStatus status, AppDbContext db, CancellationToken ct) =>
            (await db.Venues.Where(v => v.Status == status).OrderBy(v => v.SubmittedAt).ThenBy(v => v.Name)
                .Select(v => new { v.Id, v.Name, v.Address, v.SubmittedAt, OwnerName = v.Owner.Name }).ToListAsync(ct))
            .Select(v => new { v.Id, v.Name, v.Address, SubmittedAt = NepalTime.ToLocal(v.SubmittedAt), v.OwnerName }));

        admin.MapGet("/venues/{id:guid}", async (Guid id, AppDbContext db, CancellationToken ct) =>
        {
            var venue = await db.Venues.AsNoTracking().Include(v => v.Owner).Include(v => v.Courts).Include(v => v.Photos).FirstOrDefaultAsync(v => v.Id == id, ct);
            if (venue is null) return VenueNotFound();

            var history = await db.VenueReviews.Where(r => r.VenueId == id).OrderByDescending(r => r.CreatedAt).Select(r => new
            {
                r.Id, r.Decision, r.Reason, r.Note, r.CreatedAt, ReviewerName = r.Reviewer.Name,
                r.Name, r.Address, r.Latitude, r.Longitude,
            }).ToListAsync(ct);

            // The same name or place twice may mean someone is pretending to run another futsal.
            var others = await db.Venues.Where(v => v.Id != id && v.Status != VenueStatus.Rejected)
                .Select(v => new { v.Id, v.Name, v.Address, v.Status, v.Latitude, v.Longitude, OwnerName = v.Owner.Name }).ToListAsync(ct);
            var similar = others.Select(o => new
            {
                o.Id, o.Name, o.Address, o.Status, o.OwnerName,
                SameName = string.Equals(o.Name, venue.Name, StringComparison.OrdinalIgnoreCase),
                Metres = venue.Latitude is null || o.Latitude is null ? (int?)null : (int)Math.Min(int.MaxValue,
                    Geo.Metres(venue.Latitude.Value, venue.Longitude!.Value, o.Latitude.Value, o.Longitude!.Value)),
            }).Where(o => o.SameName || o.Metres <= NearbyMetres);

            return Results.Ok(new
            {
                venue.Id, venue.Name, venue.Address, venue.Latitude, venue.Longitude, venue.OpensAt, venue.ClosesAt,
                venue.ContactPhone, venue.Status, venue.Revision, SubmittedAt = NepalTime.ToLocal(venue.SubmittedAt),
                Owner = new { venue.Owner.Name, venue.Owner.Email, CreatedAt = NepalTime.ToLocal(venue.Owner.CreatedAt) },
                PhotoIds = venue.Photos.OrderBy(p => p.Position).Select(p => p.Id),
                Courts = venue.Courts.OrderBy(c => c.Name).Select(c => new { c.Id, c.Name, c.BasePricePaisa }),
                History = history.Select(r => new
                {
                    r.Id, r.Decision, r.Reason, r.Note, CreatedAt = NepalTime.ToLocal(r.CreatedAt), r.ReviewerName,
                    r.Name, r.Address, r.Latitude, r.Longitude,
                }),
                Similar = similar,
            });
        });

        admin.MapPost("/venues/{id:guid}/review", async (
            Guid id, ClaimsPrincipal me, ReviewRequest request, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            var reason = Clean(request.Reason);
            var note = Clean(request.Note);
            if (reason?.Length > MaxText || note?.Length > MaxText) return Invalid($"Use at most {MaxText} characters.");
            if (request.Decision == VenueStatus.Approved && note is null) return Invalid("Write down how you checked this futsal.");
            if (request.Decision is VenueStatus.Rejected or VenueStatus.Suspended && reason is null) return Invalid("Give the owner a reason.");

            var venue = await db.Venues.FirstOrDefaultAsync(v => v.Id == id, ct);
            if (venue is null) return VenueNotFound();
            if (venue.Revision != request.Revision) return Changed();

            if (request.Decision == VenueStatus.Approved && venue.Latitude is null) return Invalid("Place its pin on the map first.");

            var allowed = (venue.Status, request.Decision) is
                (VenueStatus.Pending, VenueStatus.Approved or VenueStatus.Rejected) or
                (VenueStatus.Rejected or VenueStatus.Suspended, VenueStatus.Approved) or
                (VenueStatus.Approved, VenueStatus.Suspended);
            if (!allowed) return Invalid($"A futsal that is {venue.Status.ToString().ToLowerInvariant()} can't be changed to that.");

            venue.Status = request.Decision;
            venue.StatusReason = request.Decision == VenueStatus.Approved ? null : reason;
            venue.Revision++;
            db.VenueReviews.Add(VenueReview.Of(venue, me.UserId(), request.Decision, venue.StatusReason, note, clock.GetUtcNow()));
            return await SaveAsync(db, ct);
        });

        // For owners who can't find their place on a map. Admins usually set it while visiting.
        admin.MapPut("/venues/{id:guid}/pin", async (
            Guid id, ClaimsPrincipal me, PinRequest request, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            if (!OwnerRules.IsInNepal(request.Latitude, request.Longitude)) return Invalid("Place the pin inside Nepal.");

            var venue = await db.Venues.FirstOrDefaultAsync(v => v.Id == id, ct);
            if (venue is null) return VenueNotFound();
            if (venue.Revision != request.Revision) return Changed();

            (venue.Latitude, venue.Longitude) = (request.Latitude, request.Longitude);
            venue.Revision++;
            // Counts as approving the new place. Otherwise the owner's next change would look like they moved it.
            if (venue.Status == VenueStatus.Approved)
                db.VenueReviews.Add(VenueReview.Of(venue, me.UserId(), VenueStatus.Approved, null, "Moved the pin.", clock.GetUtcNow()));
            return await SaveAsync(db, ct);
        });
    }

    private static async Task<IResult> SaveAsync(AppDbContext db, CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Changed();
        }
    }

    private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
    private static IResult Invalid(string message) => Results.Problem(message, statusCode: 400);
    private static IResult VenueNotFound() => Results.Problem("Futsal not found.", statusCode: 404);
    private static IResult Changed() =>
        Results.Problem("This futsal changed while you were looking at it. Check the new details, then decide.", statusCode: 409);
}
