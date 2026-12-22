using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Admin;

/// <summary>
/// Gives or takes away admin rights from the server's command line. The app itself can't do this,
/// and email addresses aren't verified yet, so nobody becomes an admin just by using a certain one.
/// </summary>
public static class AdminCommand
{
    public static async Task<string> RunAsync(AppDbContext db, string email, bool isAdmin)
    {
        email = email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email);
        if (user is null) return $"There's no account with the email {email}. Create it in the app first.";

        user.IsAdmin = isAdmin;
        await db.SaveChangesAsync();
        return $"{user.Name} ({user.Email}) is {(isAdmin ? "now" : "no longer")} an admin.";
    }
}
