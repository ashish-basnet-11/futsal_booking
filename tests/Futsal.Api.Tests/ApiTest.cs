using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Futsal.Api.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Futsal.Api.Tests;

public class TestClock(DateTimeOffset now) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = now;
    public override DateTimeOffset GetUtcNow() => Now.ToUniversalTime();
}

/// <summary>Runs the real API against real Postgres. Every test gets its own temporary database.</summary>
public abstract class ApiTest(DateTimeOffset now) : IAsyncLifetime
{
    protected const string PlayerA = "player.a@example.com";
    protected const string PlayerB = "player.b@example.com";
    protected const string Admin = "admin@example.com";

    protected readonly TestClock Clock = new(now);
    protected WebApplicationFactory<Program> App = null!;
    protected HttpClient Http = null!;
    protected readonly string PhotoFolder = Path.Combine(Path.GetTempPath(), $"futsal-photos-{Guid.NewGuid():N}");

    /// <summary>For tests that replace a service, for example one that would use the internet.</summary>
    protected virtual void Configure(IServiceCollection services) { }

    protected virtual Dictionary<string, string> Settings => [];

    public Task InitializeAsync()
    {
        var connection = $"Host=localhost;Port=5434;Database=futsal_test_{Guid.NewGuid():N};Username=futsal;Password=futsal_dev";
        App = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Development");
            host.UseSetting("ConnectionStrings:Default", connection);
            host.UseSetting("Photos:Folder", PhotoFolder);
            host.UseSetting("Payments:Khalti:SecretKey", ""); // Tests never use the key from your .env file.
            foreach (var (name, value) in Settings) host.UseSetting(name, value);
            host.ConfigureServices(s => s.Replace(ServiceDescriptor.Singleton<TimeProvider>(Clock)));
            host.ConfigureServices(Configure);
        });
        Http = NewClient();
        return Task.CompletedTask;
    }

    public async Task DisposeAsync()
    {
        await WithDb(db => db.Database.EnsureDeletedAsync());
        await App.DisposeAsync();
        if (Directory.Exists(PhotoFolder)) Directory.Delete(PhotoFolder, recursive: true);
    }

    protected HttpClient NewClient(bool cookies = false) =>
        App.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = cookies });

    /// <summary>A client logged in the way the phone app does it.</summary>
    protected async Task<HttpClient> LoggedIn(string email)
    {
        var response = await Http.PostAsJsonAsync("/auth/login", new { email, password = DevSeed.Password, client = "Native" });
        response.EnsureSuccessStatusCode();
        var login = await response.Content.ReadFromJsonAsync<JsonElement>();
        var client = NewClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", login.GetProperty("token").GetString());
        return client;
    }

    /// <summary>What an admin does in the app: opens the futsal, then decides about the details they see.</summary>
    protected static async Task<HttpResponseMessage> Review(
        HttpClient admin, Guid venueId, string decision, string? reason = null, string? note = null)
    {
        var venue = await admin.GetFromJsonAsync<JsonElement>($"/admin/venues/{venueId}");
        var revision = venue.GetProperty("revision").GetInt32();
        return await admin.PostAsJsonAsync($"/admin/venues/{venueId}/review", new { decision, reason, note, revision });
    }

    protected async Task<T> WithDb<T>(Func<AppDbContext, Task<T>> work)
    {
        await using var scope = App.Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
