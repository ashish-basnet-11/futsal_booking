using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Futsal.Api.Auth;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Tests;

public class AuthTests() : ApiTest(NepalTime.At(new DateOnly(2026, 1, 5), new TimeOnly(10, 0)))
{
    private static readonly DateTimeOffset TuesdayEvening =
        NepalTime.At(new DateOnly(2026, 1, 6), new TimeOnly(18, 0)).ToUniversalTime();

    [Fact]
    public async Task Bookings_need_a_login_and_the_old_user_header_no_longer_works()
    {
        Http.DefaultRequestHeaders.Add("X-User-Id", DevSeed.PlayerAId.ToString());

        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.GetAsync("/bookings/mine")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Book(Http)).StatusCode);
        Assert.Equal(0, await WithDb(db => db.Bookings.CountAsync()));
        Assert.Equal(HttpStatusCode.OK, (await Http.GetAsync("/venues")).StatusCode); // browsing stays open
    }

    [Fact]
    public async Task Players_only_see_their_own_bookings()
    {
        var a = await LoggedIn(PlayerA);
        var b = await LoggedIn(PlayerB);
        Assert.Equal(HttpStatusCode.Created, (await Book(a)).StatusCode);

        Assert.Equal(1, (await a.GetFromJsonAsync<JsonElement>("/bookings/mine")).GetArrayLength());
        Assert.Equal(0, (await b.GetFromJsonAsync<JsonElement>("/bookings/mine")).GetArrayLength());
    }

    [Fact]
    public async Task Web_login_uses_a_protected_cookie_and_logout_really_ends_it()
    {
        var web = NewClient(cookies: true);
        var response = await Register(web, "Sita", "  Sita@Example.com ", "a-long-password", "Web");
        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));

        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(JsonValueKind.Null, body.GetProperty("token").ValueKind); // scripts never see it
        Assert.Equal("sita@example.com", body.GetProperty("user").GetProperty("email").GetString());
        Assert.Equal("Player", body.GetProperty("user").GetProperty("role").GetString());
        Assert.Equal(HttpStatusCode.OK, (await web.GetAsync("/auth/me")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await web.PostAsync("/auth/logout", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await web.GetAsync("/auth/me")).StatusCode);

        // Even a copied cookie is useless after logging out.
        Http.DefaultRequestHeaders.Add("Cookie", cookie.Split(';')[0]);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Phone_login_gets_a_token_and_no_cookie_and_expires_after_30_days()
    {
        var response = await Register(Http, "Ram", "ram@example.com", "a-long-password", "Native");
        Assert.False(response.Headers.Contains("Set-Cookie"));
        var token = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString();
        Http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        Clock.Now += SessionService.Lifetime - TimeSpan.FromMinutes(1);
        Assert.Equal(HttpStatusCode.OK, (await Http.GetAsync("/auth/me")).StatusCode);
        Clock.Now += TimeSpan.FromMinutes(1);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Passwords_and_tokens_are_never_stored_as_typed()
    {
        var response = await Register(Http, "Ram", "ram@example.com", "a-long-password", "Native");
        var token = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;

        var user = await WithDb(db => db.Users.SingleAsync(u => u.Email == "ram@example.com"));
        var session = await WithDb(db => db.Sessions.SingleAsync(s => s.UserId == user.Id));
        Assert.DoesNotContain("a-long-password", user.PasswordHash);
        Assert.NotEmpty(user.PasswordHash);
        Assert.NotEqual(token, session.TokenHash);
    }

    [Fact]
    public async Task Wrong_password_and_unknown_email_look_the_same()
    {
        var wrong = await Login(PlayerA, "not-the-password");
        var unknown = await Login("nobody@example.com", "not-the-password");

        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);
        Assert.Equal(await Detail(wrong), await Detail(unknown));
    }

    [Fact]
    public async Task Bad_sign_ups_are_rejected()
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await Register(Http, " ", "x@example.com", "a-long-password")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Register(Http, "X", "not-an-email", "a-long-password")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Register(Http, "X", "x@example.com", "short")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Register(Http, null, null, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Register(Http, "X", "PLAYER.A@example.com", "a-long-password")).StatusCode);
    }

    [Fact]
    public async Task Nobody_can_make_themselves_an_owner_at_sign_up()
    {
        var response = await Http.PostAsJsonAsync("/auth/register",
            new { name = "X", email = "x@example.com", password = "a-long-password", client = "Native", role = "Owner" });
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Player", body.GetProperty("user").GetProperty("role").GetString());
    }

    [Fact]
    public async Task Password_guessing_is_slowed_down()
    {
        for (var i = 0; i < 10; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await Login(PlayerA, $"guess-number-{i}")).StatusCode);

        var blocked = await Login(PlayerA, DevSeed.Password);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Contains("Too many tries", await Detail(blocked));
    }

    private static Task<HttpResponseMessage> Book(HttpClient client) =>
        client.PostAsJsonAsync("/bookings", new CreateBookingRequest(DevSeed.CourtAId, TuesdayEvening));

    private static Task<HttpResponseMessage> Register(
        HttpClient http, string? name, string? email, string? password, string client = "Native") =>
        http.PostAsJsonAsync("/auth/register", new { name, email, password, client });

    private Task<HttpResponseMessage> Login(string email, string password) =>
        Http.PostAsJsonAsync("/auth/login", new { email, password, client = "Native" });

    private static async Task<string?> Detail(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString();
}
