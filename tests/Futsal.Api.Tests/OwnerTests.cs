using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Tests;

// The clock starts on Monday 5 January 2026, 10:00 in Nepal.
public class OwnerTests() : ApiTest(NepalTime.At(new DateOnly(2026, 1, 5), new TimeOnly(10, 0)))
{
    private const string DemoOwner = "owner@example.com";
    private static readonly DateOnly Tuesday = new(2026, 1, 6);

    [Fact]
    public async Task A_player_can_list_a_futsal_and_take_bookings()
    {
        var a = await LoggedIn(PlayerA);
        var venueId = await CreateVenue(a);
        Assert.Equal("Owner", (await a.GetFromJsonAsync<JsonElement>("/auth/me")).GetProperty("role").GetString());
        Assert.DoesNotContain("My Futsal", await Http.GetStringAsync("/venues")); // hidden until it has a court

        var courtId = await CreateCourt(a, venueId, Rule("Tuesday", "18:00:00", "20:00:00", 2000_00));
        Assert.DoesNotContain("My Futsal", await Http.GetStringAsync("/venues")); // and until it's approved

        var admin = await LoggedIn(Admin);
        await admin.PutAsJsonAsync($"/admin/venues/{venueId}/pin", new { latitude = 27.67, longitude = 85.31, revision = 0 });
        await Review(admin, venueId, "Approved", note: "Visited.");
        Assert.Contains("My Futsal", await Http.GetStringAsync("/venues"));

        var slots = await Http.GetFromJsonAsync<List<JsonElement>>($"/courts/{courtId}/slots?date=2026-01-06");
        Assert.Equal(12, slots!.Count); // 7:00 to 19:00
        Assert.Equal(1200_00, slots[0].GetProperty("pricePaisa").GetInt32());
        Assert.Equal(2000_00, slots[11].GetProperty("pricePaisa").GetInt32());

        var b = await LoggedIn(PlayerB);
        Assert.Equal(HttpStatusCode.Created, (await Book(b, courtId, 18)).StatusCode);
    }

    [Fact]
    public async Task Owners_cannot_see_or_change_each_others_futsals()
    {
        var a = await LoggedIn(PlayerA);
        await CreateVenue(a); // Player A is an owner too, just not of this venue
        var demo = await WithDb(db => db.Venues.SingleAsync(v => v.OwnerId == DevSeed.OwnerId));

        Assert.DoesNotContain("Demo Futsal", await a.GetStringAsync("/owner/venues"));
        Assert.Equal(HttpStatusCode.NotFound, (await a.PutAsJsonAsync($"/owner/venues/{demo.Id}", Venue())).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await a.PostAsJsonAsync($"/owner/venues/{demo.Id}/courts", Court())).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await a.PutAsJsonAsync($"/owner/courts/{DevSeed.CourtAId}", Court())).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await a.GetAsync($"/owner/venues/{demo.Id}/schedule?date=2026-01-06")).StatusCode);

        // Nothing changed, including the special prices.
        Assert.Equal("Demo Futsal", await WithDb(db => db.Venues.Where(v => v.Id == demo.Id).Select(v => v.Name).SingleAsync()));
        Assert.Equal(2, await WithDb(db => db.PricingRules.CountAsync(r => r.CourtId == DevSeed.CourtAId)));
    }

    [Fact]
    public async Task Everything_needs_a_login()
    {
        var id = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.GetAsync("/owner/venues")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.PostAsJsonAsync("/owner/venues", Venue())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.PutAsJsonAsync($"/owner/venues/{id}", Venue())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.PostAsJsonAsync($"/owner/venues/{id}/courts", Court())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.PutAsJsonAsync($"/owner/courts/{id}", Court())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.GetAsync($"/owner/venues/{id}/schedule?date=2026-01-06")).StatusCode);
    }

    [Fact]
    public async Task Schedule_shows_who_booked_and_leaves_out_expired_holds_and_other_days()
    {
        var owner = await LoggedIn(DemoOwner);
        var a = await LoggedIn(PlayerA);
        var venueId = await DemoVenueId();
        await Book(a, DevSeed.CourtAId, 18);
        await Book(a, DevSeed.CourtBId, 6);

        var courts = await Schedule(owner, venueId, Tuesday);
        Assert.Equal(["Court A", "Court B"], courts.Select(c => c.GetProperty("name").GetString()));
        var booking = Assert.Single(courts[0].GetProperty("bookings").EnumerateArray());
        Assert.Equal("Player A", booking.GetProperty("playerName").GetString());
        Assert.Equal("2026-01-06T18:00:00+05:45", booking.GetProperty("startsAt").GetString());
        // 6 AM in Nepal is still the day before in UTC, so this catches mixing them up.
        Assert.Single(courts[1].GetProperty("bookings").EnumerateArray());
        Assert.Equal(0, BookingCount(await Schedule(owner, venueId, Tuesday.AddDays(-1))));
        Assert.Equal(0, BookingCount(await Schedule(owner, venueId, Tuesday.AddDays(1))));

        await WithDb(db => db.Bookings.Where(b => b.CourtId == DevSeed.CourtBId)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, BookingStatus.Confirmed)));
        Clock.Now += BookingService.HoldLength;
        Assert.Equal(1, BookingCount(await Schedule(owner, venueId, Tuesday))); // only the confirmed one is left
    }

    [Fact]
    public async Task Changing_prices_and_hours_leaves_existing_bookings_alone()
    {
        var owner = await LoggedIn(DemoOwner);
        var a = await LoggedIn(PlayerA);
        var venueId = await DemoVenueId();
        await Book(a, DevSeed.CourtAId, 18);

        var update = new { name = "Court A", basePricePaisa = 900_00, pricingRules = new[] { Rule(null, "17:00:00", "21:00:00", 3000_00) } };
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PutAsJsonAsync($"/owner/courts/{DevSeed.CourtAId}", update)).StatusCode);
        // Saving again must replace the special prices, not clash with them.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PutAsJsonAsync($"/owner/courts/{DevSeed.CourtAId}", update)).StatusCode);
        Assert.Equal(1, await WithDb(db => db.PricingRules.CountAsync(r => r.CourtId == DevSeed.CourtAId)));
        Assert.Equal(HttpStatusCode.OK,
            (await owner.PutAsJsonAsync($"/owner/venues/{venueId}", Venue(opens: "06:00:00", closes: "12:00:00"))).StatusCode);

        var booking = (await Schedule(owner, venueId, Tuesday))[0].GetProperty("bookings")[0];
        Assert.Equal(1500_00, booking.GetProperty("pricePaisa").GetInt32());
    }

    [Fact]
    public async Task A_map_pin_is_optional_and_reaches_the_players()
    {
        var a = await LoggedIn(PlayerA);
        var venueId = await CreateVenue(a);
        await CreateCourt(a, venueId);
        var admin = await LoggedIn(Admin);
        await Rejected(Review(admin, venueId, "Approved", note: "Visited."), "pin"); // optional for the owner, not for players

        var pinned = await a.PutAsJsonAsync($"/owner/venues/{venueId}", Venue(latitude: 27.67, longitude: 85.31));
        Assert.Equal(HttpStatusCode.OK, pinned.StatusCode);
        await Review(admin, venueId, "Approved", note: "The pin is right."); // a new pin needs a check
        var venue = await PublicVenue(venueId);
        Assert.Equal(27.67, venue.GetProperty("latitude").GetDouble());
        Assert.Equal(85.31, venue.GetProperty("longitude").GetDouble());

        await Rejected(a.PostAsJsonAsync("/owner/venues", Venue(latitude: 27.67)), "pin");
        await Rejected(a.PostAsJsonAsync("/owner/venues", Venue(latitude: 85.31, longitude: 27.67)), "inside Nepal"); // swapped
    }

    [Fact]
    public async Task Mistakes_are_explained()
    {
        var a = await LoggedIn(PlayerA);
        var venueId = await CreateVenue(a);

        await Rejected(a.PostAsJsonAsync("/owner/venues", Venue(name: " ")), "name");
        await Rejected(a.PostAsJsonAsync("/owner/venues", Venue(opens: "21:00:00", closes: "06:00:00")), "Closing time");
        await Rejected(a.PostAsJsonAsync("/owner/venues", Venue(opens: "06:00:00", closes: "06:30:00")), "Closing time");

        var courts = $"/owner/venues/{venueId}/courts";
        await Rejected(a.PostAsJsonAsync(courts, Court(price: 0)), "standard price");
        await Rejected(a.PostAsJsonAsync(courts, Court(rules: Rule(null, "18:00:00", "17:00:00", 100_00))), "end after");
        await Rejected(a.PostAsJsonAsync(courts, Court(rules: Rule(null, "17:00:00", "18:00:00", -5))), "special price");
        await Rejected(a.PostAsJsonAsync(courts, Court(rules:
            [Rule("Saturday", "06:00:00", "12:00:00", 100_00), Rule("Saturday", "11:00:00", "13:00:00", 200_00)])), "Saturday overlap");

        await CreateCourt(a, venueId);
        Assert.Equal(HttpStatusCode.Conflict, (await a.PostAsJsonAsync(courts, Court())).StatusCode); // same name again
        Assert.Equal(1, await WithDb(db => db.Courts.CountAsync(c => c.VenueId == venueId)));
    }

    private static object Venue(string name = "My Futsal", string opens = "07:00:00", string closes = "19:00:00",
        double? latitude = null, double? longitude = null) =>
        new { name, address = "Lalitpur", opensAt = opens, closesAt = closes, contactPhone = "9800000000", latitude, longitude };

    private static object Court(int price = 1200_00, params object[] rules) =>
        new { name = "Main court", basePricePaisa = price, pricingRules = rules };

    private static object Rule(string? day, string startsAt, string endsAt, int pricePaisa) =>
        new { day, startsAt, endsAt, pricePaisa };

    private static Task<HttpResponseMessage> Book(HttpClient player, Guid courtId, int hour) =>
        player.PostAsJsonAsync("/bookings", new CreateBookingRequest(courtId, NepalTime.At(Tuesday, new TimeOnly(hour, 0))));

    private static async Task<Guid> CreateVenue(HttpClient owner) => await NewId(await owner.PostAsJsonAsync("/owner/venues", Venue()));

    private static async Task<Guid> CreateCourt(HttpClient owner, Guid venueId, params object[] rules) =>
        await NewId(await owner.PostAsJsonAsync($"/owner/venues/{venueId}/courts", Court(rules: rules)));

    private static async Task<Guid> NewId(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private async Task<JsonElement> PublicVenue(Guid id) =>
        (await Http.GetFromJsonAsync<List<JsonElement>>("/venues"))!.Single(v => v.GetProperty("id").GetGuid() == id);

    private Task<Guid> DemoVenueId() => WithDb(db => db.Venues.Where(v => v.OwnerId == DevSeed.OwnerId).Select(v => v.Id).SingleAsync());

    private static async Task<List<JsonElement>> Schedule(HttpClient owner, Guid venueId, DateOnly date) =>
        (await owner.GetFromJsonAsync<List<JsonElement>>($"/owner/venues/{venueId}/schedule?date={date:yyyy-MM-dd}"))!;

    private static int BookingCount(List<JsonElement> courts) => courts.Sum(c => c.GetProperty("bookings").GetArrayLength());

    private static async Task Rejected(Task<HttpResponseMessage> request, string because)
    {
        var response = await request;
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(because, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString());
    }
}
