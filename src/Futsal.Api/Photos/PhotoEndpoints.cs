using System.Security.Claims;
using Futsal.Api.Admin;
using Futsal.Api.Auth;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Photos;

public record PhotoOrderRequest(List<Guid>? PhotoIds);

/// <summary>Photos of a futsal. Owners manage their own, admins can remove any, and everyone can see them.</summary>
public static class PhotoEndpoints
{
    public const string RateLimit = "photos";
    public const int MaxPhotos = 5;
    public const int MaxBytes = 15 * 1024 * 1024;

    public static void MapPhotoEndpoints(this IEndpointRouteBuilder app)
    {
        // Needs no login, so <img> works everywhere. The random id is the only way to find a photo that isn't listed.
        app.MapGet("/photos/{id:guid}/{size}", (Guid id, string size, HttpContext http, IPhotoStore store) =>
        {
            if (size is not ("small" or "large") || store.Open(FileName(id, size)) is not { } file) return PhotoNotFound();
            // A photo never changes, but one that was removed shouldn't live on in browsers for long.
            http.Response.Headers.CacheControl = "public, max-age=86400";
            http.Response.Headers.XContentTypeOptions = "nosniff";
            return Results.File(file, "image/jpeg");
        });

        // The body is the photo itself.
        app.MapPost("/owner/venues/{id:guid}/photos", async (
            Guid id, ClaimsPrincipal me, HttpRequest request, AppDbContext db, IPhotoStore store, TimeProvider clock, CancellationToken ct) =>
        {
            var userId = me.UserId();
            if (!await db.Venues.AnyAsync(v => v.Id == id && v.OwnerId == userId, ct)) return VenueNotFound();
            if (await db.VenuePhotos.CountAsync(p => p.VenueId == id, ct) >= MaxPhotos) return Full();

            if (await ReadAsync(request, ct) is not { } upload)
                return Results.Problem($"That photo is over {MaxBytes / 1024 / 1024} MB. Choose a smaller one.", statusCode: 413);
            if (await PhotoProcessor.ProcessAsync(upload, ct) is not { } made)
                return Results.Problem("We can't read that photo. Use a JPEG, PNG or WebP picture.", statusCode: 400);

            // Uploads at the same moment wait for each other here, so together they can't pass the limit.
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await db.Database.ExecuteSqlAsync($"SELECT 1 FROM venues WHERE id = {id} FOR UPDATE", ct);
            var positions = await db.VenuePhotos.Where(p => p.VenueId == id).Select(p => p.Position).ToListAsync(ct);
            if (positions.Count >= MaxPhotos) return Full();

            var photo = new VenuePhoto { Id = Guid.NewGuid(), VenueId = id, Position = positions.DefaultIfEmpty(-1).Max() + 1, CreatedAt = clock.GetUtcNow() };
            db.VenuePhotos.Add(photo);
            await db.SaveChangesAsync(ct);
            try
            {
                await store.SaveAsync(FileName(photo.Id, "large"), made.Large, ct);
                await store.SaveAsync(FileName(photo.Id, "small"), made.Small, ct);
                await tx.CommitAsync(ct);
            }
            catch
            {
                DeleteFiles(store, photo.Id);
                throw;
            }
            return Results.Json(new { photo.Id }, statusCode: 201);
        }).RequireAuthorization().RequireRateLimiting(RateLimit);

        // The first one is the cover.
        app.MapPut("/owner/venues/{id:guid}/photos", async (
            Guid id, ClaimsPrincipal me, PhotoOrderRequest request, AppDbContext db, CancellationToken ct) =>
        {
            var userId = me.UserId();
            if (!await db.Venues.AnyAsync(v => v.Id == id && v.OwnerId == userId, ct)) return VenueNotFound();

            var photos = await db.VenuePhotos.Where(p => p.VenueId == id).ToListAsync(ct);
            var order = request.PhotoIds ?? [];
            if (order.Count != photos.Count || !order.ToHashSet().SetEquals(photos.Select(p => p.Id)))
                return Results.Problem("The photos changed in the meantime. Open this page again, then try once more.", statusCode: 409);

            foreach (var photo in photos) photo.Position = order.IndexOf(photo.Id);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        }).RequireAuthorization();

        app.MapDelete("/owner/photos/{id:guid}", (Guid id, ClaimsPrincipal me, AppDbContext db, IPhotoStore store, CancellationToken ct) =>
        {
            var userId = me.UserId();
            return RemoveAsync(id, db.VenuePhotos.Where(p => p.Id == id && p.Venue.OwnerId == userId), store, ct);
        }).RequireAuthorization();

        app.MapDelete("/admin/photos/{id:guid}", (Guid id, AppDbContext db, IPhotoStore store, CancellationToken ct) =>
            RemoveAsync(id, db.VenuePhotos.Where(p => p.Id == id), store, ct)).RequireAuthorization(AdminEndpoints.Policy);
    }

    private static async Task<IResult> RemoveAsync(Guid id, IQueryable<VenuePhoto> photo, IPhotoStore store, CancellationToken ct)
    {
        if (await photo.ExecuteDeleteAsync(ct) == 0) return PhotoNotFound();
        DeleteFiles(store, id);
        return Results.NoContent();
    }

    /// <summary>Null if the upload is too large. Counts while reading, because the stated length can be missing.</summary>
    private static async Task<byte[]?> ReadAsync(HttpRequest request, CancellationToken ct)
    {
        if (request.ContentLength > MaxBytes) return null;
        using var upload = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = await request.Body.ReadAsync(buffer, ct)) > 0)
        {
            if (upload.Length + read > MaxBytes) return null;
            upload.Write(buffer, 0, read);
        }
        return upload.ToArray();
    }

    private static void DeleteFiles(IPhotoStore store, Guid id)
    {
        store.Delete(FileName(id, "large"));
        store.Delete(FileName(id, "small"));
    }

    private static string FileName(Guid id, string size) => $"{id:N}-{size}.jpg";
    private static IResult Full() => Results.Problem($"A futsal can have {MaxPhotos} photos. Remove one first.", statusCode: 409);
    private static IResult PhotoNotFound() => Results.Problem("Photo not found.", statusCode: 404);
    private static IResult VenueNotFound() => Results.Problem("Futsal not found.", statusCode: 404);
}
