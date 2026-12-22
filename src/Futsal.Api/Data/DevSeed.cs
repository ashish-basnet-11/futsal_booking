using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Data;

/// <summary>Sample data for local development and tests. IDs are fixed so they're easy to reuse.</summary>
public static class DevSeed
{
    public static readonly Guid OwnerId = new("00000000-0000-0000-0000-000000000001");
    public static readonly Guid PlayerAId = new("00000000-0000-0000-0000-00000000000a");
    public static readonly Guid PlayerBId = new("00000000-0000-0000-0000-00000000000b");
    public static readonly Guid CourtAId = new("00000000-0000-0000-0000-0000000000c1");
    public static readonly Guid CourtBId = new("00000000-0000-0000-0000-0000000000c2");

    // Every sample account uses this password. It never runs outside Development.
    public const string Password = "futsal-demo";

    public static async Task RunAsync(AppDbContext db, IPasswordHasher<User> hasher, DateTimeOffset now)
    {
        if (!await db.Users.AnyAsync()) await AddSampleDataAsync(db, now);

        // Also covers sample accounts created before login existed.
        Guid[] sampleIds = [OwnerId, PlayerAId, PlayerBId];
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
