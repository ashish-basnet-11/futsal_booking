using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Data;

/// <summary>Sample data for local development and tests. IDs are fixed so they're easy to reuse.</summary>
public static class DevSeed
{
    public static readonly Guid OwnerId = new("00000000-0000-0000-0000-000000000001");
    public static readonly Guid AdminId = new("00000000-0000-0000-0000-0000000000ad");
    public static readonly Guid PlayerAId = new("00000000-0000-0000-0000-00000000000a");
    public static readonly Guid PlayerBId = new("00000000-0000-0000-0000-00000000000b");
    public static readonly Guid CourtAId = new("00000000-0000-0000-0000-0000000000c1");
    public static readonly Guid CourtBId = new("00000000-0000-0000-0000-0000000000c2");

    // Owns the futsals that only exist to fill the map. It has no password, so nobody can log in to it.
    private static readonly Guid MapOwnerId = new("00000000-0000-0000-0000-000000000002");

    // Every sample account uses this password. It never runs outside Development.
    public const string Password = "futsal-demo";

    public static async Task RunAsync(AppDbContext db, IPasswordHasher<User> hasher, DateTimeOffset now)
    {
        if (!await db.Users.AnyAsync()) await AddSampleDataAsync(db, now);

        // Separate, so databases created before the map get them too.
        if (!await db.Users.AnyAsync(u => u.Id == MapOwnerId)) await AddMapFutsalsAsync(db, now);

        if (!await db.Users.AnyAsync(u => u.Id == AdminId)) await AddAdminAsync(db, now);

        // Also covers sample accounts created before login existed.
        Guid[] sampleIds = [OwnerId, AdminId, PlayerAId, PlayerBId];
        foreach (var user in await db.Users.Where(u => sampleIds.Contains(u.Id) && u.PasswordHash == "").ToListAsync())
            user.PasswordHash = hasher.HashPassword(user, Password);
        await db.SaveChangesAsync();
    }

    private static async Task AddSampleDataAsync(AppDbContext db, DateTimeOffset now)
    {
        db.Users.AddRange(
            new User { Id = OwnerId, Name = "Demo Owner", Email = "owner@example.com", Role = UserRole.Owner, CreatedAt = now },
            new User { Id = PlayerAId, Name = "Player A", Email = "player.a@example.com", Role = UserRole.Player, CreatedAt = now },
            new User { Id = PlayerBId, Name = "Player B", Email = "player.b@example.com", Role = UserRole.Player, CreatedAt = now });

        db.Venues.Add(new Venue
        {
            OwnerId = OwnerId,
            Name = "Demo Futsal",
            Address = "Kathmandu",
            OpensAt = new TimeOnly(6, 0),
            ClosesAt = new TimeOnly(21, 0),
            Courts = [MakeCourt(CourtAId, "Court A"), MakeCourt(CourtBId, "Court B")],
        });

        await db.SaveChangesAsync();
    }

    /// <summary>A sample admin, who has approved the sample futsals.</summary>
    private static async Task AddAdminAsync(AppDbContext db, DateTimeOffset now)
    {
        db.Users.Add(new User { Id = AdminId, Name = "Sample Admin", Email = "admin@example.com", Role = UserRole.Player, IsAdmin = true, CreatedAt = now });
        foreach (var venue in await db.Venues.Where(v => v.OwnerId == OwnerId || v.OwnerId == MapOwnerId).ToListAsync())
        {
            (venue.Status, venue.SubmittedAt) = (VenueStatus.Approved, now);
            db.VenueReviews.Add(VenueReview.Of(venue, AdminId, VenueStatus.Approved, null, "Sample futsal.", now));
        }
        await db.SaveChangesAsync();
    }

    /// <summary>Made-up futsals around the Kathmandu valley. The places are real, the futsals aren't.</summary>
    private static async Task AddMapFutsalsAsync(AppDbContext db, DateTimeOffset now)
    {
        foreach (var demo in await db.Venues.Where(v => v.OwnerId == OwnerId && v.Name == "Demo Futsal" && v.Latitude == null).ToListAsync())
            (demo.Latitude, demo.Longitude) = (27.7050, 85.3220);

        db.Users.Add(new User { Id = MapOwnerId, Name = "Sample Futsals", Email = "samples@example.com", Role = UserRole.Owner, CreatedAt = now });
        db.Venues.AddRange(
            MapFutsal("Nutmeg Arena", "New Baneshwor, Kathmandu", 27.6915, 85.3420, 6, 22, 1200, 1700, 2),
            MapFutsal("Two Touch Futsal", "Jawalakhel, Lalitpur", 27.6727, 85.3137, 6, 21, 1300, 1800, 2),
            MapFutsal("Golden Boot Ground", "Baluwatar, Kathmandu", 27.7260, 85.3300, 7, 21, 1400, 1900, 1),
            MapFutsal("Five a Side House", "Kalanki, Kathmandu", 27.6935, 85.2815, 6, 21, 900, 1300, 2),
            MapFutsal("Back Heel Futsal", "Boudha, Kathmandu", 27.7200, 85.3640, 6, 22, 1100, 1600, 1),
            MapFutsal("Corner Flag Futsal", "Satdobato, Lalitpur", 27.6585, 85.3247, 5, 21, 1000, 1500, 3),
            MapFutsal("Old Brick Futsal", "Suryabinayak, Bhaktapur", 27.6665, 85.4240, 6, 20, 800, 1200, 1),
            MapFutsal("Keeper's Yard", "Budhanilkantha, Kathmandu", 27.7640, 85.3600, 7, 20, 1000, 1400, 1));
        await db.SaveChangesAsync();
    }

    private static Venue MapFutsal(
        string name, string address, double latitude, double longitude, int opens, int closes, int rupees, int eveningRupees, int courts) => new()
    {
        OwnerId = MapOwnerId,
        Name = name,
        Address = address,
        Latitude = latitude,
        Longitude = longitude,
        OpensAt = new TimeOnly(opens, 0),
        ClosesAt = new TimeOnly(closes, 0),
        Courts = Enumerable.Range(0, courts).Select(i => new Court
        {
            Name = $"Court {(char)('A' + i)}",
            BasePricePaisa = rupees * 100,
            PricingRules = [new() { StartsAt = new(17, 0), EndsAt = new(closes, 0), PricePaisa = eveningRupees * 100 }],
        }).ToList(),
    };

    private static Court MakeCourt(Guid id, string name) => new()
    {
        Id = id,
        Name = name,
        BasePricePaisa = 1000_00,
        PricingRules =
        [
            new() { Day = null, StartsAt = new(17, 0), EndsAt = new(21, 0), PricePaisa = 1500_00 },
            new() { Day = DayOfWeek.Saturday, StartsAt = new(6, 0), EndsAt = new(21, 0), PricePaisa = 1800_00 },
        ],
    };
}
