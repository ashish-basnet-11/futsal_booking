using System.Security.Cryptography;
using System.Text;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Auth;

/// <summary>
/// A login is a random token. The client keeps the token and the database keeps only its hash,
/// so a leaked database can't be used to log in as anyone. Deleting the row ends the login.
/// </summary>
public class SessionService(AppDbContext db, TimeProvider clock)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(30);

    public async Task<string> CreateAsync(Guid userId, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await db.Sessions.Where(s => s.UserId == userId && s.ExpiresAt <= now).ExecuteDeleteAsync(ct);

        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        db.Sessions.Add(new Session { UserId = userId, TokenHash = Hash(token), CreatedAt = now, ExpiresAt = now + Lifetime });
        await db.SaveChangesAsync(ct);
        return token;
    }

    public Task<User?> FindUserAsync(string token, CancellationToken ct)
    {
        var hash = Hash(token);
        var now = clock.GetUtcNow();
        return db.Sessions.AsNoTracking()
            .Where(s => s.TokenHash == hash && s.ExpiresAt > now)
            .Select(s => s.User)
            .FirstOrDefaultAsync(ct);
    }

    public Task EndAsync(string token, CancellationToken ct)
    {
        var hash = Hash(token);
        return db.Sessions.Where(s => s.TokenHash == hash).ExecuteDeleteAsync(ct);
    }

    // A fast hash is fine here because the token is 256 random bits, impossible to guess.
    // Passwords are guessable, so they use a slow hash instead (see AuthEndpoints).
    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
