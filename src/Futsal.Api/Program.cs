using System.Security.Claims;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Futsal.Api.Admin;
using Futsal.Api.Auth;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Futsal.Api.Owners;
using Futsal.Api.Photos;
using Futsal.Api.Places;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddDbContext<AppDbContext>((services, o) => o
    .UseNpgsql(services.GetRequiredService<IConfiguration>().GetConnectionString("Default"))
    .UseSnakeCaseNamingConvention());
builder.Services.AddScoped<BookingService>();
builder.Services.AddSingleton<IPhotoStore, FolderPhotoStore>();
builder.Services.AddMemoryCache(o => o.SizeLimit = 2000); // Remembered place searches.
builder.Services.AddHttpClient<PlaceSearch>(http =>
{
    http.Timeout = TimeSpan.FromSeconds(6);
    http.DefaultRequestHeaders.UserAgent.ParseAdd("futsal-booking");
});

builder.Services.AddScoped<SessionService>();
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddAuthentication(SessionAuthHandler.SchemeName)
    .AddScheme<AuthenticationSchemeOptions, SessionAuthHandler>(SessionAuthHandler.SchemeName, null);
builder.Services.AddAuthorization(o =>
    o.AddPolicy(AdminEndpoints.Policy, p => p.RequireClaim(SessionAuthHandler.AdminClaim, "true")));

// Slows down password guessing: 10 tries a minute from one address.
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = async (context, _) =>
        await Results.Problem("Too many tries. Wait a minute, then try again.", statusCode: 429)
            .ExecuteAsync(context.HttpContext);
    o.AddPolicy(AuthEndpoints.RateLimit, http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }));
    // Counted per account, because players on one Wi-Fi share an address.
    o.AddPolicy(PlaceEndpoints.RateLimit, http => RateLimitPartition.GetFixedWindowLimiter(
        http.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "nobody",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) }));
    o.AddPolicy(PhotoEndpoints.RateLimit, http => RateLimitPartition.GetFixedWindowLimiter(
        http.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "nobody",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) }));
});

// Browsers block a web page from calling an API on another address unless the API allows it.
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? [])
    .AllowCredentials() // Lets the web app send its login cookie.
    .AllowAnyHeader()
    .AllowAnyMethod()));

var app = builder.Build();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter(); // After login, because some limits count per account.

if (app.Environment.IsDevelopment()) app.MapOpenApi();
app.MapAuthEndpoints();
app.MapBookingEndpoints();
app.MapOwnerEndpoints();
app.MapAdminEndpoints();
app.MapPlaceEndpoints();
app.MapPhotoEndpoints();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
    if (app.Environment.IsDevelopment())
        await DevSeed.RunAsync(
            db,
            scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>(),
            scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow());

    if (args is ["make-admin" or "remove-admin", var email])
    {
        Console.WriteLine(await AdminCommand.RunAsync(db, email, isAdmin: args[0] == "make-admin"));
        return;
    }
}

app.Run();
