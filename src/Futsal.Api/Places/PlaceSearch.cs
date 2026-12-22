using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Futsal.Api.Places;

/// <summary>IsVenue is true for futsals and other sports places, and false for areas, streets and landmarks.</summary>
public record PlaceView(string Name, string Address, double Latitude, double Longitude, bool IsVenue);

/// <summary>
/// Looks up places in Nepal by name. The data is OpenStreetMap's, searched with Photon. Its free public
/// server is for light use without guarantees, so answers are kept for a day. To use your own server,
/// set Places:Url.
/// </summary>
public class PlaceSearch(HttpClient http, IMemoryCache cache, IConfiguration config, ILogger<PlaceSearch> logger)
{
    private const int Asked = 15;
    private const int Shown = 6;

    /// <summary>Null means the search service didn't answer, which is different from finding nothing.</summary>
    public async Task<List<PlaceView>?> FindAsync(string query, CancellationToken ct)
    {
        var key = $"places:{query.ToLowerInvariant()}";
        if (cache.TryGetValue(key, out List<PlaceView>? known)) return known;

        var url = config["Places:Url"] ?? "https://photon.komoot.io/api/";
        try
        {
            // Near Kathmandu first, and only inside a box around Nepal.
            using var answer = await http.GetFromJsonAsync<JsonDocument>(
                $"{url}?q={Uri.EscapeDataString(query)}&lang=en&limit={Asked}&lat=27.7&lon=85.32&bbox=80.0,26.3,88.3,30.5", ct);
            var places = answer!.RootElement.GetProperty("features").EnumerateArray()
                .Select(Read).OfType<PlaceView>()
                .DistinctBy(p => (p.Name, p.Address)) // Long roads come back once for every piece.
                .Take(Shown).ToList();
            return cache.Set(key, places, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromDays(1), Size = 1 });
        }
        catch (Exception e) when (!ct.IsCancellationRequested &&
            e is HttpRequestException or OperationCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
        {
            logger.LogWarning(e, "The place search didn't answer properly.");
            return null;
        }
    }

    private static PlaceView? Read(JsonElement feature)
    {
        var about = feature.GetProperty("properties");
        string? Text(string property) => about.TryGetProperty(property, out var value) ? value.GetString() : null;

        // The box also covers parts of India.
        if (Text("name") is not { } name || Text("countrycode") != "NP") return null;

        var address = new[] { Text("street"), Text("district") ?? Text("locality"), Text("city") }
            .Where(part => !string.IsNullOrEmpty(part) && part != name).Distinct();
        var point = feature.GetProperty("geometry").GetProperty("coordinates");
        return new PlaceView(name, string.Join(", ", address), point[1].GetDouble(), point[0].GetDouble(),
            IsVenue: Text("osm_value") is "pitch" or "sports_centre" or "stadium" || name.Contains("futsal", StringComparison.OrdinalIgnoreCase));
    }
}
