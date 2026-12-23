using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Tests;

// The clock says Monday 5 January 2026, 10:00 in Nepal. Demo Futsal is open from 6 AM to 9 PM.
public class BlockTests() : ApiTest(NepalTime.At(new DateOnly(2026, 1, 5), new TimeOnly(10, 0)))
{
    private static readonly DateOnly Monday = new(2026, 1, 5);
    private static readonly DateOnly Tuesday = new(2026, 1, 6);

    [Fact]
    public async Task Blocked_hours_cannot_be_booked_until_they_are_opened_again()
    {
        var (owner, venueId) = await DemoOwnerAndVenue();
        var player = await LoggedIn(PlayerA);
        Assert.Equal(HttpStatusCode.Created, (await Block(owner, venueId, " Ram, 98000 ", (DevSeed.CourtAId, 18), (DevSeed.CourtAId, 19), (DevSeed.CourtBId, 18))).StatusCode);

        Assert.False(await IsFree(DevSeed.CourtAId, 18));
        Assert.False(await IsFree(DevSeed.CourtAId, 19));
        Assert.True(await IsFree(DevSeed.CourtAId, 20));
        Assert.Equal(HttpStatusCode.Conflict, (await Hold(player, DevSeed.CourtAId, 18)).StatusCode);

        var court = (await Schedule(owner, venueId))[0];
        var blocked = court.GetProperty("bookings").EnumerateArray().ToList();
        Assert.Equal(2, blocked.Count);
        Assert.All(blocked, b => Assert.Equal("Blocked", b.GetProperty("status").GetString()));
        Assert.Equal("Ram, 98000", blocked[0].GetProperty("note").GetString());
        Assert.Equal(JsonValueKind.Null, blocked[0].GetProperty("playerName").ValueKind);
        Assert.Equal(13, court.GetProperty("freeSlots").GetArrayLength()); // 15 hours minus 2

        // Nobody's personal list shows it, not even the owner's.
        Assert.Empty((await owner.GetFromJsonAsync<List<JsonElement>>("/bookings/mine"))!);
        // Players see that the hour is taken, and nothing else.
        Assert.DoesNotContain("Ram", await Http.GetStringAsync($"/courts/{DevSeed.CourtAId}/slots?date=2026-01-06"));

        var id = blocked[0].GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/owner/blocks/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.DeleteAsync($"/owner/blocks/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Hold(player, DevSeed.CourtAId, 18)).StatusCode);
    }

    [Fact]
    public async Task Blocking_is_all_or_nothing_and_never_replaces_a_player()
    {
        var (owner, venueId) = await DemoOwnerAndVenue();
        var player = await LoggedIn(PlayerA);
        await Hold(player, DevSeed.CourtBId, 18);

        Assert.Equal(HttpStatusCode.Conflict, (await Block(owner, venueId, null, (DevSeed.CourtAId, 18), (DevSeed.CourtBId, 18))).StatusCode);
        Assert.True(await IsFree(DevSeed.CourtAId, 18));

        // A player's booking can't be removed as if it were a block.
        var id = await WithDb(db => db.Bookings.Select(b => b.Id).SingleAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await owner.DeleteAsync($"/owner/blocks/{id}")).StatusCode);

        Clock.Now += BookingService.HoldLength; // The hold ran out, so the hour is free again.
        Assert.Equal(HttpStatusCode.Created, (await Block(owner, venueId, null, (DevSeed.CourtBId, 18))).StatusCode);
    }

    [Fact]
    public async Task A_player_and_the_owner_cannot_both_get_the_same_hour()
    {
        var (owner, venueId) = await DemoOwnerAndVenue();
        var player = await LoggedIn(PlayerA);
        for (var hour = 6; hour < 14; hour++)
        {
            // In opposite orders, so requests that lock several courts would show a deadlock.
            var answers = await Task.WhenAll(
                Block(owner, venueId, null, (DevSeed.CourtAId, hour), (DevSeed.CourtBId, hour)),
                Block(owner, venueId, null, (DevSeed.CourtBId, hour), (DevSeed.CourtAId, hour)),
                Hold(player, DevSeed.CourtAId, hour));
            Assert.Single(answers, a => a.StatusCode == HttpStatusCode.Created);
            Assert.Equal(2, answers.Count(a => a.StatusCode == HttpStatusCode.Conflict));
        }
    }

    [Fact]
    public async Task Only_the_owner_can_block_and_open_hours()
    {
        var (owner, venueId) = await DemoOwnerAndVenue();
        var other = await LoggedIn(PlayerB);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Block(Http, venueId, null, (DevSeed.CourtAId, 18))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.DeleteAsync($"/owner/blocks/{Guid.NewGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Block(other, venueId, null, (DevSeed.CourtAId, 18))).StatusCode);

        // Through their own futsal, with someone else's court.
        var created = await other.PostAsJsonAsync("/owner/venues", new { name = "Mine", address = "Patan", opensAt = "06:00:00", closesAt = "21:00:00", contactPhone = "9800000000" });
        var mine = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await Block(other, mine, null, (DevSeed.CourtAId, 18))).StatusCode);

        await Block(owner, venueId, null, (DevSeed.CourtAId, 18));
        var id = await WithDb(db => db.Bookings.Select(b => b.Id).SingleAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"/owner/blocks/{id}")).StatusCode);
        Assert.False(await IsFree(DevSeed.CourtAId, 18));
    }

    [Fact]
    public async Task Only_real_hours_that_are_not_over_can_be_blocked()
    {
        var (owner, venueId) = await DemoOwnerAndVenue();
        async Task<HttpStatusCode> At(DateOnly date, TimeOnly time) =>
            (await Send(owner, venueId, null, new { courtId = DevSeed.CourtAId, startsAt = NepalTime.At(date, time) })).StatusCode;

        Clock.Now += TimeSpan.FromMinutes(20); // 10:20
        Assert.Equal(HttpStatusCode.BadRequest, await At(Monday, new(9, 0)));       // over
        Assert.Equal(HttpStatusCode.Created, await At(Monday, new(10, 0)));         // a walk-in playing right now
        Assert.Equal(HttpStatusCode.BadRequest, await At(Tuesday, new(18, 30)));    // not on the hour
        Assert.Equal(HttpStatusCode.BadRequest, await At(Tuesday, new(22, 0)));     // closed
        Assert.Equal(HttpStatusCode.BadRequest, await At(Monday.AddDays(31), new(18, 0)));
        Assert.Equal(HttpStatusCode.BadRequest, await At(DateOnly.MaxValue, new(0, 0)));
        Assert.Equal(HttpStatusCode.BadRequest, (await Block(owner, venueId, null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Block(owner, venueId, new string('x', 101), (DevSeed.CourtAId, 18))).StatusCode);

        // The same hour twice in one request is one block.
        Assert.Equal(HttpStatusCode.Created, (await Block(owner, venueId, null, (DevSeed.CourtAId, 18), (DevSeed.CourtAId, 18))).StatusCode);
        Assert.Equal(2, await WithDb(db => db.Bookings.CountAsync()));

        // Hours that are over aren't offered: 11 AM to 9 PM is left today.
        var today = (await owner.GetFromJsonAsync<List<JsonElement>>($"/owner/venues/{venueId}/schedule?date=2026-01-05"))![0];
        Assert.Equal(10, today.GetProperty("freeSlots").GetArrayLength());
    }

    private async Task<(HttpClient, Guid)> DemoOwnerAndVenue() => (await LoggedIn("owner@example.com"),
        await WithDb(db => db.Venues.Where(v => v.OwnerId == DevSeed.OwnerId).Select(v => v.Id).SingleAsync()));

    private static Task<HttpResponseMessage> Block(HttpClient who, Guid venueId, string? note, params (Guid Court, int Hour)[] hours) =>
        Send(who, venueId, note, hours.Select(h => (object)new { courtId = h.Court, startsAt = NepalTime.At(Tuesday, new TimeOnly(h.Hour, 0)) }).ToArray());

    private static Task<HttpResponseMessage> Send(HttpClient who, Guid venueId, string? note, params object[] hours) =>
        who.PostAsJsonAsync($"/owner/venues/{venueId}/blocks", new { hours, note });

    private static Task<HttpResponseMessage> Hold(HttpClient who, Guid courtId, int hour) =>
        who.PostAsJsonAsync("/bookings", new { courtId, startsAt = NepalTime.At(Tuesday, new TimeOnly(hour, 0)) });

    private static async Task<List<JsonElement>> Schedule(HttpClient owner, Guid venueId) =>
        (await owner.GetFromJsonAsync<List<JsonElement>>($"/owner/venues/{venueId}/schedule?date=2026-01-06"))!;

    private async Task<bool> IsFree(Guid courtId, int hour) =>
        (await Http.GetFromJsonAsync<List<SlotView>>($"/courts/{courtId}/slots?date=2026-01-06"))!
            .Single(s => NepalTime.ToLocal(s.StartsAt).Hour == hour).Available;
}
