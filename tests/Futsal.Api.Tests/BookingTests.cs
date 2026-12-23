using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Futsal.Api.Tests;

// The clock starts on Monday 5 January 2026, 10:00 in Nepal.
public class BookingTests() : ApiTest(NepalTime.At(Monday, new TimeOnly(10, 0)))
{
    private static readonly DateOnly Monday = new(2026, 1, 5);
    private static readonly DateOnly Tuesday = new(2026, 1, 6);
    private static readonly DateOnly Saturday = new(2026, 1, 10);

    [Fact]
    public async Task Twenty_people_booking_the_same_slot_at_once_gives_exactly_one_booking()
    {
        var players = new[] { await LoggedIn(PlayerA), await LoggedIn(PlayerB) };
        var attempts = Enumerable.Range(0, 20)
            .Select(i => Book(players[i % 2], Tuesday, 18));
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
            PricePaisa = 100, CreatedAt = Clock.GetUtcNow(),
        };

        await WithDb(db => { db.Bookings.Add(Raw(18, 0)); return db.SaveChangesAsync(); });
        var error = await Assert.ThrowsAsync<DbUpdateException>(() =>
            WithDb(db => { db.Bookings.Add(Raw(18, 30)); return db.SaveChangesAsync(); }));

        Assert.Equal("ex_bookings_no_overlap", Assert.IsType<PostgresException>(error.InnerException).ConstraintName);
    }

    [Fact]
    public async Task Next_slot_and_other_court_stay_bookable()
    {
        var a = await LoggedIn(PlayerA);
        var b = await LoggedIn(PlayerB);
        Assert.Equal(HttpStatusCode.Created, (await Book(a, Tuesday, 18)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Book(b, Tuesday, 19)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Book(b, Tuesday, 18, DevSeed.CourtBId)).StatusCode);
    }

    [Fact]
    public async Task Unpaid_hold_blocks_the_slot_for_ten_minutes_then_frees_it()
    {
        var a = await LoggedIn(PlayerA);
        var b = await LoggedIn(PlayerB);
        await Book(a, Tuesday, 18);

        Clock.Now += TimeSpan.FromMinutes(9);
        Assert.False(await IsAvailable(Tuesday, 18));
        Assert.Equal(HttpStatusCode.Conflict, (await Book(b, Tuesday, 18)).StatusCode);

        Clock.Now += TimeSpan.FromMinutes(1);
        Assert.True(await IsAvailable(Tuesday, 18));
        Assert.Equal(HttpStatusCode.Created, (await Book(b, Tuesday, 18)).StatusCode);

        var mine = await a.GetFromJsonAsync<JsonElement>("/bookings/mine");
        Assert.Equal("Expired", mine[0].GetProperty("status").GetString());
        Assert.Equal("Court A", mine[0].GetProperty("courtName").GetString());
        Assert.Equal("Demo Futsal", mine[0].GetProperty("venueName").GetString());
    }

    [Fact]
    public async Task Confirmed_booking_is_not_released_when_the_hold_time_passes()
    {
        var a = await LoggedIn(PlayerA);
        var b = await LoggedIn(PlayerB);
        await Book(a, Tuesday, 18);
        await WithDb(db => db.Bookings.ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Confirmed)));

        Clock.Now += TimeSpan.FromHours(1);
        Assert.False(await IsAvailable(Tuesday, 18));
        Assert.Equal(HttpStatusCode.Conflict, (await Book(b, Tuesday, 18)).StatusCode);
    }

    [Fact]
    public async Task Cancelling_a_hold_frees_the_hour_straight_away()
    {
        var a = await LoggedIn(PlayerA);
        var b = await LoggedIn(PlayerB);
        var id = await IdOf(await Book(a, Tuesday, 18));

        Assert.Equal(HttpStatusCode.Unauthorized, (await Cancel(Http, id)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Cancel(b, id)).StatusCode); // someone else's
        Assert.False(await IsAvailable(Tuesday, 18));

        Assert.Equal(HttpStatusCode.NoContent, (await Cancel(a, id)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Cancel(a, id)).StatusCode); // pressed twice
        Assert.True(await IsAvailable(Tuesday, 18));
        var mine = await a.GetFromJsonAsync<JsonElement>("/bookings/mine");
        Assert.Equal("Cancelled", mine[0].GetProperty("status").GetString());

        // Cancelling the old hold again must not touch the new one.
        Assert.Equal(HttpStatusCode.Created, (await Book(b, Tuesday, 18)).StatusCode);
        await Cancel(a, id);
        Assert.False(await IsAvailable(Tuesday, 18));
    }

    [Fact]
    public async Task Only_a_running_hold_can_be_cancelled()
    {
        var a = await LoggedIn(PlayerA);
        var paid = await IdOf(await Book(a, Tuesday, 18));
        await WithDb(db => db.Bookings.ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Confirmed)));
        Assert.Equal(HttpStatusCode.Conflict, (await Cancel(a, paid)).StatusCode);
        Assert.False(await IsAvailable(Tuesday, 18));

        var late = await IdOf(await Book(a, Tuesday, 19));
        Clock.Now += BookingService.HoldLength;
        Assert.Equal(HttpStatusCode.Conflict, (await Cancel(a, late)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Cancel(a, Guid.NewGuid())).StatusCode);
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
        var a = await LoggedIn(PlayerA);
        Assert.Equal(HttpStatusCode.BadRequest, (await Book(a, Monday, 9)).StatusCode);        // past
        Assert.Equal(HttpStatusCode.BadRequest, (await Book(a, Tuesday, 18, minute: 30)).StatusCode); // not a slot
        Assert.Equal(HttpStatusCode.BadRequest, (await Book(a, Tuesday, 21)).StatusCode);      // closed
        Assert.Equal(HttpStatusCode.BadRequest, (await Book(a, Monday.AddDays(31), 18)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Book(a, Tuesday, 18, Guid.NewGuid())).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Http.GetAsync($"/courts/{DevSeed.CourtAId}/slots?date=9999-12-31")).StatusCode);
    }

    [Fact]
    public async Task All_courts_are_listed_together_with_their_own_free_slots()
    {
        var a = await LoggedIn(PlayerA);
        await Book(a, Tuesday, 18);
        await Book(a, Tuesday, 6, DevSeed.CourtBId); // still Monday in UTC

        var courts = (await Http.GetFromJsonAsync<List<JsonElement>>("/slots?date=2026-01-06"))!;
        List<int> Taken(Guid court) => courts.Single(c => c.GetProperty("courtId").GetGuid() == court)
            .GetProperty("slots").EnumerateArray().Where(s => !s.GetProperty("available").GetBoolean())
            .Select(s => s.GetProperty("startsAt").GetDateTimeOffset().Hour).ToList();

        Assert.Equal(await WithDb(db => db.Courts.CountAsync()), courts.Count);
        Assert.Equal([18], Taken(DevSeed.CourtAId));
        Assert.Equal([6], Taken(DevSeed.CourtBId));
        Assert.Equal(HttpStatusCode.BadRequest, (await Http.GetAsync("/slots?date=2026-01-04")).StatusCode);
    }

    [Theory]
    [InlineData("http://localhost:8081", true)]
    [InlineData("https://somewhere-else.example", false)]
    public async Task Only_the_web_app_may_call_the_api_from_a_browser(string origin, bool allowed)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/venues");
        request.Headers.Add("Origin", origin);
        var response = await Http.SendAsync(request);
        Assert.Equal(allowed, response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    private static DateTimeOffset At(DateOnly date, int hour, int minute = 0) =>
        NepalTime.At(date, new TimeOnly(hour, minute)).ToUniversalTime();

    private static Task<HttpResponseMessage> Book(HttpClient player, DateOnly date, int hour, Guid? court = null, int minute = 0) =>
        player.PostAsJsonAsync("/bookings", new CreateBookingRequest(court ?? DevSeed.CourtAId, At(date, hour, minute)));

    private static Task<HttpResponseMessage> Cancel(HttpClient player, Guid id) => player.PostAsync($"/bookings/{id}/cancel", null);

    private static async Task<Guid> IdOf(HttpResponseMessage booked) =>
        (await booked.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

    private async Task<List<JsonElement>> Slots(DateOnly date) =>
        (await Http.GetFromJsonAsync<List<JsonElement>>($"/courts/{DevSeed.CourtAId}/slots?date={date:yyyy-MM-dd}"))!;

    private static JsonElement SlotAt(List<JsonElement> slots, int hour) =>
        slots.Single(s => s.GetProperty("startsAt").GetDateTimeOffset().Hour == hour);

    private static int PriceAt(List<JsonElement> slots, int hour) => SlotAt(slots, hour).GetProperty("pricePaisa").GetInt32();

    private async Task<bool> IsAvailable(DateOnly date, int hour) =>
        SlotAt(await Slots(date), hour).GetProperty("available").GetBoolean();
}
