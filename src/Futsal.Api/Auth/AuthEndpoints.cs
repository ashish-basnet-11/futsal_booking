using System.Net.Mail;
using System.Security.Claims;
using Futsal.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Futsal.Api.Auth;

public enum ClientKind { Web, Native }

public record RegisterRequest(string? Name, string? Email, string? Password, ClientKind Client);
public record LoginRequest(string? Email, string? Password, ClientKind Client);
public record UserView(Guid Id, string Name, string Email, UserRole Role, bool IsAdmin, string? Phone);

/// <summary>Token is only filled in for the phone app. The web app gets a cookie that scripts can't read.</summary>
public record LoginView(UserView User, string? Token);

public static class AuthEndpoints
{
    public const string RateLimit = "auth";
    private const int MinPassword = 8;
    private const int MaxPassword = 128;

    // Checked when the email is unknown, so that takes as long as a wrong password
    // and the response time doesn't reveal who has an account.
    private static readonly string DummyHash = new PasswordHasher<User>().HashPassword(null!, Guid.NewGuid().ToString());

    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/auth");

        auth.MapPost("/register", async (
            RegisterRequest request, HttpContext http, AppDbContext db, IPasswordHasher<User> hasher,
            SessionService sessions, TimeProvider clock, CancellationToken ct) =>
        {
            var name = request.Name?.Trim() ?? "";
            var email = NormalizeEmail(request.Email);
            var password = request.Password ?? "";

            if (name.Length is 0 or > 100) return Invalid("Enter your name.");
            if (!IsEmail(email)) return Invalid("Enter a valid email address.");
            if (password.Length < MinPassword) return Invalid($"Use a password with at least {MinPassword} characters.");
            if (password.Length > MaxPassword) return Invalid($"Use a password with at most {MaxPassword} characters.");

            var user = new User { Name = name, Email = email, Role = UserRole.Player, CreatedAt = clock.GetUtcNow() };
            user.PasswordHash = hasher.HashPassword(user, password);
            db.Users.Add(user);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                return Results.Problem("There's already an account with that email. Log in instead.", statusCode: 409);
            }

            return await LogInAsync(http, sessions, user, request.Client, ct);
        }).RequireRateLimiting(RateLimit);

        auth.MapPost("/login", async (
            LoginRequest request, HttpContext http, AppDbContext db, IPasswordHasher<User> hasher,
            SessionService sessions, CancellationToken ct) =>
        {
            var email = NormalizeEmail(request.Email);
            var password = request.Password ?? "";
            var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);

            var correct = password.Length <= MaxPassword &&
                hasher.VerifyHashedPassword(user!, user?.PasswordHash ?? DummyHash, password) != PasswordVerificationResult.Failed;
            if (user is null || !correct)
                return Results.Problem("Wrong email or password.", statusCode: 401);

            return await LogInAsync(http, sessions, user, request.Client, ct);
        }).RequireRateLimiting(RateLimit);

        auth.MapPost("/logout", async (HttpContext http, SessionService sessions, CancellationToken ct) =>
        {
            if (SessionAuthHandler.ReadToken(http.Request) is { Length: > 0 } token) await sessions.EndAsync(token, ct);
            http.Response.Cookies.Delete(SessionAuthHandler.CookieName, CookieOptions(http));
            return Results.NoContent();
        });

        auth.MapGet("/me", (ClaimsPrincipal me) => new UserView(
            me.UserId(),
            me.FindFirstValue(ClaimTypes.Name)!,
            me.FindFirstValue(ClaimTypes.Email)!,
            Enum.Parse<UserRole>(me.FindFirstValue(ClaimTypes.Role)!),
            me.HasClaim(SessionAuthHandler.AdminClaim, "true"),
            me.FindFirstValue(ClaimTypes.MobilePhone) is { Length: > 0 } phone ? phone : null)).RequireAuthorization();
    }

    private static async Task<IResult> LogInAsync(
        HttpContext http, SessionService sessions, User user, ClientKind client, CancellationToken ct)
    {
        var token = await sessions.CreateAsync(user.Id, ct);
        var view = new UserView(user.Id, user.Name, user.Email, user.Role, user.IsAdmin, user.Phone);
        if (client == ClientKind.Native) return Results.Ok(new LoginView(view, token));

        var options = CookieOptions(http);
        options.MaxAge = SessionService.Lifetime;
        http.Response.Cookies.Append(SessionAuthHandler.CookieName, token, options);
        return Results.Ok(new LoginView(view, null));
    }

    private static CookieOptions CookieOptions(HttpContext http) => new()
    {
        HttpOnly = true, // Scripts can't read it, so injected code can't steal the login.
        SameSite = SameSiteMode.Lax, // Other sites can't make a user's browser send bookings.
        // HTTPS only, except in development, which uses plain http://localhost.
        Secure = !http.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment(),
        Path = "/",
    };

    private static string NormalizeEmail(string? email) => (email ?? "").Trim().ToLowerInvariant();

    private static bool IsEmail(string email) =>
        email.Length <= 254 && MailAddress.TryCreate(email, out var parsed) && parsed.Address == email;

    private static IResult Invalid(string message) => Results.Problem(message, statusCode: 400);
}
