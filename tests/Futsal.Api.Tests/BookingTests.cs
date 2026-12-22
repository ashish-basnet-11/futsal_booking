using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;

namespace Futsal.Api.Tests;

public class TestClock(DateTimeOffset now) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = now;
    public override DateTimeOffset GetUtcNow() => Now.ToUniversalTime();
}

/// <summary>Runs the real API against real Postgres. Every test gets its own temporary database.</summary>
public class BookingTests : IAsyncLifetime
{
    // Monday 5 January 2026, 10:00 in Nepal.
    private static readonly DateOnly Monday = new(2026, 1, 5);
    private static readonly DateOnly Tuesday = new(2026, 1, 6);
    private static readonly DateOnly Saturday = new(2026, 1, 10);

    private readonly TestClock _clock = new(NepalTime.At(Monday, new TimeOnly(10, 0)));
    private WebApplicationFactory<Program> _app = null!;
    private HttpClient _http = null!;

    public Task InitializeAsync()
    {
        var connection = $"Host=localhost;Port=5434;Database=futsal_test_{Guid.NewGuid():N};Username=futsal;Password=futsal_dev";
        _app = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Development");
            host.UseSetting("ConnectionStrings:Default", connection);
            host.ConfigureServices(s => s.Replace(ServiceDescriptor.Singleton<TimeProvider>(_clock)));
        });
        _http = _app.CreateClient();
        return Task.CompletedTask;
    }

    public async Task DisposeAsync()
    {
        await WithDb(db => db.Database.EnsureDeletedAsync());
        await _app.DisposeAsync();
    }

    [Fact]
    public async Task Twenty_people_booking_the_same_slot_at_once_gives_exactly_one_booking()
    {
        var attempts = Enumerable.Range(0, 20)
            .Select(i => Book(i % 2 == 0 ? DevSeed.PlayerAId : DevSeed.PlayerBId, Tuesday, 18));
        var statuses = (await Task.WhenAll(attempts)).Select(r => r.StatusCode).ToList();

        Assert.Equal(1, statuses.Count(s => s == HttpStatusCode.Created));
        Assert.Equal(19, statuses.Count(s => s == HttpStatusCode.Conflict));
        Assert.Equal(1, await WithDb(db => db.Bookings.CountAsync()));
    }

    [Fact]
    public async Task Database_rejects_overlap_even_when_the_booking_code_is_bypassed()
    {
        Booking Raw(int hour, int minute) => new()
        {
            CourtId = DevSeed.CourtAId, PlayerId = DevSeed.PlayerAId, Status = BookingStatus.Confirmed,
            StartsAt = At(Tuesday, hour, minute), EndsAt = At(Tuesday, hour + 1, minute),
            PricePaisa = 100, CreatedAt = _clock.GetUtcNow(),
        };

        await WithDb(db => { db.Bookings.Add(Raw(18, 0)); return db.SaveChangesAsync(); });
        var error = await Assert.ThrowsAsync<DbUpdateException>(() =>
            WithDb(db => { db.Bookings.Add(Raw(18, 30)); return db.SaveChangesAsync(); }));

        Assert.Equal("ex_bookings_no_overlap", Assert.IsType<PostgresException>(error.InnerException).ConstraintName);
    }

    [Fact]
    public async Task Next_slot_and_other_court_stay_bookable()
    {
        Assert.Equal(HttpStatusCode.Created, (await Book(DevSeed.PlayerAId, Tuesday, 18)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Book(DevSeed.PlayerBId, Tuesday, 19)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Book(DevSeed.PlayerBId, Tuesday, 18, DevSeed.CourtBId)).StatusCode);
    }

    [Fact]
    public async Task Unpaid_hold_blocks_the_slot_for_ten_minutes_then_frees_it()
    {
        await Book(DevSeed.PlayerAId, Tuesday, 18);

        _clock.Now += TimeSpan.FromMinutes(9);
        Assert.False(await IsAvailable(Tuesday, 18));
        Assert.Equal(HttpStatusCode.Conflict, (await Book(DevSeed.PlayerBId, Tuesday, 18)).StatusCode);

        _clock.Now += TimeSpan.FromMinutes(1);
        Assert.True(await IsAvailable(Tuesday, 18));
        Assert.Equal(HttpStatusCode.Created, (await Book(DevSeed.PlayerBId, Tuesday, 18)).StatusCode);

        var request = new HttpRequestMessage(HttpMethod.Get, "/bookings/mine");
        request.Headers.Add("X-User-Id", DevSeed.PlayerAId.ToString());
        var mine = await (await _http.SendAsync(request)).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Expired", mine[0].GetProperty("status").GetString());
        Assert.Equal("Court A", mine[0].GetProperty("courtName").GetString());
        Assert.Equal("Demo Futsal", mine[0].GetProperty("venueName").GetString());
    }

    [Fact]
    public async Task Confirmed_booking_is_not_released_when_the_hold_time_passes()
    {
        await Book(DevSeed.PlayerAId, Tuesday, 18);
        await WithDb(db => db.Bookings.ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Confirmed)));

        _clock.Now += TimeSpan.FromHours(1);
        Assert.False(await IsAvailable(Tuesday, 18));
        Assert.Equal(HttpStatusCode.Conflict, (await Book(DevSeed.PlayerBId, Tuesday, 18)).StatusCode);
    }

    [Fact]
    public async Task Slots_use_nepal_time_and_the_right_prices()
    {
        var tuesday = await Slots(Tuesday);
        Assert.Equal(15, tuesday.Count); // 6:00 to 21:00
        Assert.Equal("2026-01-06T06:00:00+05:45", tuesday[0].GetProperty("startsAt").GetString());
        Assert.Equal(1000_00, PriceAt(tuesday, 16));
        Assert.Equal(1500_00, PriceAt(tuesday, 17));
        Assert.Equal(1800_00, PriceAt(await Slots(Saturday), 17)); // Saturday beats the evening rule

        // Today: slots that have already started can't be booked.
        Assert.False(await IsAvailable(Monday, 10));
        Assert.True(await IsAvailable(Monday, 11));
    }

    [Fact]
    public async Task Bad_requests_are_rejected()
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await Book(DevSeed.PlayerAId, Monday, 9)).StatusCode);        // past
        Assert.Equal(HttpStatusCode.BadRequest, (await Book(DevSeed.PlayerAId, Tuesday, 18, minute: 30)).StatusCode); // not a slot
        Assert.Equal(HttpStatusCode.BadRequest, (await Book(DevSeed.PlayerAId, Tuesday, 21)).StatusCode);      // closed
        Assert.Equal(HttpStatusCode.BadRequest, (await Book(DevSeed.PlayerAId, Monday.AddDays(31), 18)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Book(DevSeed.PlayerAId, Tuesday, 18, Guid.NewGuid())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Book(Guid.NewGuid(), Tuesday, 18)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _http.GetAsync($"/courts/{DevSeed.CourtAId}/slots?date=9999-12-31")).StatusCode);
    }

    [Theory]
    [InlineData("http://localhost:8081", true)]
    [InlineData("https://somewhere-else.example", false)]
    public async Task Only_the_web_app_may_call_the_api_from_a_browser(string origin, bool allowed)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/venues");
        request.Headers.Add("Origin", origin);
        var response = await _http.SendAsync(request);
        Assert.Equal(allowed, response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    private static DateTimeOffset At(DateOnly date, int hour, int minute = 0) =>
        NepalTime.At(date, new TimeOnly(hour, minute)).ToUniversalTime();

    private Task<HttpResponseMessage> Book(Guid player, DateOnly date, int hour, Guid? court = null, int minute = 0)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/bookings")
        {
            Content = JsonContent.Create(new CreateBookingRequest(court ?? DevSeed.CourtAId, At(date, hour, minute))),
        };
        request.Headers.Add("X-User-Id", player.ToString());
        return _http.SendAsync(request);
    }

    private async Task<List<JsonElement>> Slots(DateOnly date) =>
        (await _http.GetFromJsonAsync<List<JsonElement>>($"/courts/{DevSeed.CourtAId}/slots?date={date:yyyy-MM-dd}"))!;

    private static JsonElement SlotAt(List<JsonElement> slots, int hour) =>
        slots.Single(s => s.GetProperty("startsAt").GetDateTimeOffset().Hour == hour);

    private static int PriceAt(List<JsonElement> slots, int hour) => SlotAt(slots, hour).GetProperty("pricePaisa").GetInt32();

    private async Task<bool> IsAvailable(DateOnly date, int hour) =>
        SlotAt(await Slots(date), hour).GetProperty("available").GetBoolean();

    private async Task<T> WithDb<T>(Func<AppDbContext, Task<T>> work)
    {
        await using var scope = _app.Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
