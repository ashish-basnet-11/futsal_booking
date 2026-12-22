namespace Futsal.Api.Places;

public static class PlaceEndpoints
{
    public const string RateLimit = "places";

    /// <summary>Goes through our API instead of straight from the app, so searches can be limited and the provider changed.</summary>
    public static void MapPlaceEndpoints(this IEndpointRouteBuilder app) =>
        app.MapGet("/places", async (string? q, PlaceSearch search, CancellationToken ct) =>
        {
            var query = q?.Trim() ?? "";
            if (query.Length is < 3 or > 100) return Results.Problem("Type at least 3 letters.", statusCode: 400);

            return await search.FindAsync(query, ct) is { } places
                ? Results.Ok(places)
                : Results.Problem("The search isn't working right now. You can still drag the map to the right place.", statusCode: 503);
        }).RequireAuthorization().RequireRateLimiting(RateLimit);
}
