using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Futsal.Api.Admin;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Tests;

// The clock starts on Monday 5 January 2026, 10:00 in Nepal.
public class ApprovalTests() : ApiTest(NepalTime.At(new DateOnly(2026, 1, 5), new TimeOnly(10, 0)))
{
    [Fact]
    public async Task A_new_futsal_cannot_be_seen_or_booked_until_it_is_approved()
    {
        var owner = await LoggedIn(PlayerA);
        var player = await LoggedIn(PlayerB);
        var (venueId, courtId) = await ListFutsal(owner);

        Assert.False(await IsListed(venueId));
        Assert.DoesNotContain(courtId.ToString(), await Http.GetStringAsync("/slots?date=2026-01-06"));
        Assert.Equal(HttpStatusCode.NotFound, (await Http.GetAsync($"/courts/{courtId}/slots?date=2026-01-06")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Book(player, courtId)).StatusCode);
        Assert.Equal("Pending", await OwnerSees(owner, "status"));

        Assert.Equal(HttpStatusCode.NoContent, (await Review(await LoggedIn(Admin), venueId, "Approved", note: "Visited.")).StatusCode);
        Assert.True(await IsListed(venueId));
        Assert.Equal(HttpStatusCode.Created, (await Book(player, courtId)).StatusCode);
    }

    [Fact]
    public async Task Only_admins_can_review_and_listing_a_futsal_does_not_make_one()
    {
        var owner = await LoggedIn(PlayerA);
        var (venueId, _) = await ListFutsal(owner);
        object approve = new { decision = "Approved", note = "Trust me.", revision = 0 };

        foreach (var (client, expected) in new[] { (Http, HttpStatusCode.Unauthorized), (owner, HttpStatusCode.Forbidden) })
        {
            Assert.Equal(expected, (await client.GetAsync("/admin/venues?status=Pending")).StatusCode);
            Assert.Equal(expected, (await client.GetAsync($"/admin/venues/{venueId}")).StatusCode);
            Assert.Equal(expected, (await client.PostAsJsonAsync($"/admin/venues/{venueId}/review", approve)).StatusCode);
        }
        Assert.False(await IsListed(venueId));
    }

    [Fact]
    public async Task The_admin_command_takes_effect_at_once()
    {
        var a = await LoggedIn(PlayerA);
        Assert.Contains("now an admin", await WithDb(db => AdminCommand.RunAsync(db, " Player.A@example.com ", isAdmin: true)));
        Assert.Equal(HttpStatusCode.OK, (await a.GetAsync("/admin/venues?status=Pending")).StatusCode);
        Assert.True((await a.GetFromJsonAsync<JsonElement>("/auth/me")).GetProperty("isAdmin").GetBoolean());

        await WithDb(db => AdminCommand.RunAsync(db, PlayerA, isAdmin: false));
        Assert.Equal(HttpStatusCode.Forbidden, (await a.GetAsync("/admin/venues?status=Pending")).StatusCode);
        Assert.Contains("no account", await WithDb(db => AdminCommand.RunAsync(db, "nobody@example.com", isAdmin: true)));
    }

    [Fact]
    public async Task A_rejected_owner_sees_why_and_can_fix_it()
    {
        var owner = await LoggedIn(PlayerA);
        var admin = await LoggedIn(Admin);
        var (venueId, _) = await ListFutsal(owner);

        Assert.Equal(HttpStatusCode.BadRequest, (await Review(admin, venueId, "Rejected")).StatusCode); // needs a reason
        await Review(admin, venueId, "Rejected", reason: "The pin is in a river.", note: "Looked at the map.");
        Assert.Equal("The pin is in a river.", await OwnerSees(owner, "statusReason"));
        Assert.DoesNotContain("Looked at the map.", await owner.GetStringAsync("/owner/venues")); // notes are for admins

        await Save(owner, venueId, latitude: 27.68);
        Assert.Equal("Pending", await OwnerSees(owner, "status"));
        Assert.Null(await OwnerSees(owner, "statusReason"));
    }

    [Fact]
    public async Task Changing_what_was_approved_needs_a_new_review_but_small_changes_do_not()
    {
        var owner = await LoggedIn(PlayerA);
        var admin = await LoggedIn(Admin);
        var (venueId, _) = await ListFutsal(owner);
        await Review(admin, venueId, "Approved", note: "Visited.");

        await Save(owner, venueId, opensAt: "08:00:00", phone: "+977 01-5550000");
        await Save(owner, venueId, latitude: 27.671); // about 110 m
        Assert.True(await IsListed(venueId));

        await Save(owner, venueId, latitude: 27.672); // another 110 m, so 220 m from what was approved
        Assert.False(await IsListed(venueId));
        await Review(admin, venueId, "Approved", note: "Still right.");
        Assert.True(await IsListed(venueId));

        await Save(owner, venueId, latitude: 27.672, name: "Famous Futsal");
        Assert.False(await IsListed(venueId));
    }

    [Fact]
    public async Task Details_that_changed_during_the_review_cannot_be_approved()
    {
        var owner = await LoggedIn(PlayerA);
        var admin = await LoggedIn(Admin);
        var (venueId, _) = await ListFutsal(owner);
        var seen = (await admin.GetFromJsonAsync<JsonElement>($"/admin/venues/{venueId}")).GetProperty("revision").GetInt32();

        await Save(owner, venueId, name: "Someone Else's Futsal");
        var late = await admin.PostAsJsonAsync($"/admin/venues/{venueId}/review", new { decision = "Approved", note = "Visited.", revision = seen });
        Assert.Equal(HttpStatusCode.Conflict, late.StatusCode);
        Assert.False(await IsListed(venueId));
    }

    [Fact]
    public async Task Suspending_stops_new_bookings_and_keeps_old_ones()
    {
        var owner = await LoggedIn(PlayerA);
        var player = await LoggedIn(PlayerB);
        var admin = await LoggedIn(Admin);
        var (venueId, courtId) = await ListFutsal(owner);
        await Review(admin, venueId, "Approved", note: "Visited.");
        await Book(player, courtId);

        Assert.Equal(HttpStatusCode.NoContent, (await Review(admin, venueId, "Suspended", reason: "Two players found it closed.")).StatusCode);
        Assert.False(await IsListed(venueId));
        Assert.Equal(HttpStatusCode.NotFound, (await Book(player, courtId, hour: 17)).StatusCode);
        Assert.Equal(1, (await player.GetFromJsonAsync<JsonElement>("/bookings/mine")).GetArrayLength());

        await Save(owner, venueId, name: "New Name"); // editing doesn't lift a suspension
        Assert.Equal("Suspended", await OwnerSees(owner, "status"));
    }

    [Fact]
    public async Task Bookings_racing_a_suspension_never_land_after_it()
    {
        var owner = await LoggedIn(PlayerA);
        var player = await LoggedIn(PlayerB);
        var admin = await LoggedIn(Admin);
        var (venueId, courtId) = await ListFutsal(owner);
        await Review(admin, venueId, "Approved", note: "Visited.");

        // Several players, because one can only keep three hours waiting.
        var players = new[] { owner, player, admin, await LoggedIn("owner@example.com") };
        var bookings = Enumerable.Range(7, 12).Select(hour => Book(players[hour % 4], courtId, hour)).ToList();
        var suspended = Review(admin, venueId, "Suspended", reason: "Checking something.");
        Assert.Equal(HttpStatusCode.NoContent, (await suspended).StatusCode);
        Assert.All(await Task.WhenAll(bookings), b => Assert.Contains(b.StatusCode, new[] { HttpStatusCode.Created, HttpStatusCode.NotFound }));

        Assert.Equal(HttpStatusCode.NotFound, (await Book(player, courtId, 18)).StatusCode);
    }

    [Fact]
    public async Task Admins_see_the_history_and_futsals_that_look_the_same()
    {
        var owner = await LoggedIn(PlayerA);
        var admin = await LoggedIn(Admin);
        var (venueId, _) = await ListFutsal(owner);
        await Save(owner, venueId, name: "nutmeg arena"); // a sample futsal somewhere else

        var venue = await admin.GetFromJsonAsync<JsonElement>($"/admin/venues/{venueId}");
        var similar = Assert.Single(venue.GetProperty("similar").EnumerateArray());
        Assert.True(similar.GetProperty("sameName").GetBoolean());

        await Review(admin, venueId, "Rejected", reason: "Not yours.");
        venue = await admin.GetFromJsonAsync<JsonElement>($"/admin/venues/{venueId}");
        var entry = Assert.Single(venue.GetProperty("history").EnumerateArray());
        Assert.Equal("Sample Admin", entry.GetProperty("reviewerName").GetString());
        Assert.Equal("nutmeg arena", entry.GetProperty("name").GetString());
    }

    [Fact]
    public async Task Admins_can_place_the_pin_and_owners_cannot_undo_it_by_accident()
    {
        var owner = await LoggedIn(PlayerA);
        var admin = await LoggedIn(Admin);
        var (venueId, _) = await ListFutsal(owner);
        Task<HttpResponseMessage> Pin(HttpClient who, double latitude, double longitude, int revision) =>
            who.PutAsJsonAsync($"/admin/venues/{venueId}/pin", new { latitude, longitude, revision });

        Assert.Equal(HttpStatusCode.Forbidden, (await Pin(owner, 27.70, 85.32, 0)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Pin(admin, 85.32, 27.70, 0)).StatusCode); // swapped
        Assert.Equal(HttpStatusCode.NoContent, (await Pin(admin, 27.70, 85.30, 0)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Pin(admin, 27.71, 85.30, 0)).StatusCode); // already changed

        // The owner opened the form before the pin was placed, and saves now.
        var details = new { name = "My Futsal", address = "Lalitpur", opensAt = "08:00:00", closesAt = "19:00:00", contactPhone = "9800000000", revision = 0 };
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync($"/owner/venues/{venueId}", details)).StatusCode);

        await Review(admin, venueId, "Approved", note: "Visited.");
        Assert.Equal(HttpStatusCode.NoContent, (await Pin(admin, 27.75, 85.30, 2)).StatusCode); // far away, but it's an admin
        Assert.True(await IsListed(venueId));
        await Save(owner, venueId, opensAt: "08:00:00", latitude: 27.75);
        Assert.True(await IsListed(venueId));
    }

    [Fact]
    public async Task One_account_cannot_fill_the_review_list()
    {
        var owner = await LoggedIn(PlayerA);
        for (var i = 0; i < 5; i++) await ListFutsal(owner);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync("/owner/venues", Details())).StatusCode);
    }

    private static object Details(
        string name = "My Futsal", string opensAt = "07:00:00", string phone = "9800000000", double latitude = 27.67) =>
        new { name, address = "Lalitpur", opensAt, closesAt = "19:00:00", contactPhone = phone, latitude, longitude = 85.30 };

    private static async Task Save(
        HttpClient owner, Guid id, string name = "My Futsal", string opensAt = "07:00:00", string phone = "9800000000", double latitude = 27.67) =>
        (await owner.PutAsJsonAsync($"/owner/venues/{id}", Details(name, opensAt, phone, latitude))).EnsureSuccessStatusCode();

    private static async Task<(Guid Venue, Guid Court)> ListFutsal(HttpClient owner)
    {
        var venueId = await NewId(await owner.PostAsJsonAsync("/owner/venues", Details()));
        var court = new { name = "Court A", basePricePaisa = 1000_00, pricingRules = Array.Empty<object>() };
        return (venueId, await NewId(await owner.PostAsJsonAsync($"/owner/venues/{venueId}/courts", court)));
    }

    private static async Task<Guid> NewId(HttpResponseMessage response) =>
        (await response.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

    private async Task<bool> IsListed(Guid id) => (await Http.GetStringAsync("/venues")).Contains(id.ToString());

    private static async Task<string?> OwnerSees(HttpClient owner, string property) =>
        (await owner.GetFromJsonAsync<JsonElement>("/owner/venues"))[0].GetProperty(property).GetString();

    private static Task<HttpResponseMessage> Book(HttpClient player, Guid courtId, int hour = 18) =>
        player.PostAsJsonAsync("/bookings", new CreateBookingRequest(courtId, NepalTime.At(new DateOnly(2026, 1, 6), new TimeOnly(hour, 0))));
}
