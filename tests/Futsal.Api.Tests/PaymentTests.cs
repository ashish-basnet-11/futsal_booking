using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Futsal.Api.Payments;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Futsal.Api.Tests;

// The clock starts on Monday 5 January 2026, 10:00 in Nepal. Khalti and eSewa are played by FakeGateways.
public class PaymentTests() : ApiTest(NepalTime.At(new DateOnly(2026, 1, 5), new TimeOnly(10, 0)))
{
    private static readonly DateOnly Monday = new(2026, 1, 5);
    private static readonly DateOnly Tuesday = new(2026, 1, 6);
    private const string Owner = "owner@example.com";
    private readonly FakeGateways _gateways = new();

    protected override Dictionary<string, string> Settings => new() { ["Payments:Khalti:SecretKey"] = "test-key" };

    protected override void Configure(IServiceCollection services)
    {
        services.AddHttpClient<KhaltiGateway>().ConfigurePrimaryHttpMessageHandler(() => _gateways);
        services.AddHttpClient<EsewaGateway>().ConfigurePrimaryHttpMessageHandler(() => _gateways);
    }

    // ---- At the futsal ----

    [Fact]
    public async Task Owner_accepts_a_player_who_pays_at_the_futsal()
    {
        var (player, owner) = (await LoggedIn(PlayerA), await LoggedIn(Owner));
        var id = await Hold(player, 18);
        Assert.Equal(HttpStatusCode.BadRequest, (await Ask(player, id, "call me")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Ask(await LoggedIn(PlayerB), id)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Ask(player, id)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Ask(player, id)).StatusCode); // asking again doesn't buy more time
        Assert.Equal("9800000000", (await player.GetFromJsonAsync<JsonElement>("/auth/me")).GetProperty("phone").GetString());

        Clock.Now += TimeSpan.FromMinutes(119); // far past the 10 minutes of a normal hold
        var request = Assert.Single((await owner.GetFromJsonAsync<List<JsonElement>>("/owner/requests"))!);
        Assert.Equal("9800000000", request.GetProperty("playerPhone").GetString());

        Assert.Equal(HttpStatusCode.Conflict, (await player.PostAsync($"/owner/bookings/{id}/accept", null)).StatusCode); // not their futsal
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/owner/bookings/{id}/accept", null)).StatusCode);
        Assert.Empty((await owner.GetFromJsonAsync<List<JsonElement>>("/owner/requests"))!);

        Clock.Now += TimeSpan.FromHours(3);
        Assert.Equal(("Confirmed", true), await Mine(player, id));
        var booked = Assert.Single((await player.GetFromJsonAsync<List<JsonElement>>("/bookings/mine"))!);
        Assert.Equal((27.7050, 85.3220), (booked.GetProperty("latitude").GetDouble(), booked.GetProperty("longitude").GetDouble())); // for directions
        Assert.Equal(HttpStatusCode.Conflict, (await Book(await LoggedIn(PlayerB), 18)).StatusCode);
    }

    [Fact]
    public async Task Declining_or_not_answering_frees_the_hour()
    {
        var (player, other, owner) = (await LoggedIn(PlayerA), await LoggedIn(PlayerB), await LoggedIn(Owner));
        var declined = await Hold(player, 18);
        await Ask(player, declined);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/owner/bookings/{declined}/decline", null)).StatusCode);
        Assert.Equal("Declined", (await Mine(player, declined)).Status);
        Assert.Equal(HttpStatusCode.Created, (await Book(other, 18)).StatusCode);

        var ignored = await Hold(player, 19);
        await Ask(player, ignored);
        Clock.Now += BookingService.RequestLength;
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"/owner/bookings/{ignored}/accept", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Book(other, 19)).StatusCode);

        // A player who calls to say they aren't coming.
        var accepted = await Hold(player, 20);
        await Ask(player, accepted);
        await owner.PostAsync($"/owner/bookings/{accepted}/accept", null);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsync($"/owner/bookings/{accepted}/decline", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Book(other, 20)).StatusCode);
    }

    [Fact]
    public async Task A_request_never_outlasts_the_start_of_the_game()
    {
        var player = await LoggedIn(PlayerA);
        var id = await Hold(player, 11, Monday);
        await Ask(player, id);
        Assert.Equal(At(Monday, 11), await WithDb(db => db.Bookings.Where(b => b.Id == id).Select(b => b.HoldExpiresAt).SingleAsync()));
    }

    [Fact]
    public async Task A_player_can_only_keep_three_hours_waiting()
    {
        var player = await LoggedIn(PlayerA);
        var tries = await Task.WhenAll(Enumerable.Range(6, 8).Select(hour => Book(player, hour, court: hour % 2 == 0 ? DevSeed.CourtAId : DevSeed.CourtBId)));
        Assert.Equal(BookingService.MaxHolds, tries.Count(t => t.StatusCode == HttpStatusCode.Created));
        Assert.Equal(HttpStatusCode.Created, (await Book(await LoggedIn(PlayerB), 20)).StatusCode);

        Clock.Now += BookingService.HoldLength;
        Assert.Equal(HttpStatusCode.Created, (await Book(player, 19)).StatusCode);
    }

    // ---- Online ----

    [Theory]
    [InlineData("Khalti")]
    [InlineData("Esewa")]
    public async Task A_payment_the_gateway_confirms_books_the_hour_once(string gateway)
    {
        var player = await LoggedIn(PlayerA);
        var id = await Hold(player, 18);
        var payment = await Pay(player, id, gateway);

        // Coming back proves nothing until the gateway says so itself.
        await Http.GetAsync($"/payments/{payment}/return/web?status=Completed&data=COMPLETE");
        Assert.Equal("Held", (await Mine(player, id)).Status);

        _gateways.Paid = true;
        var browser = App.CreateClient(new() { AllowAutoRedirect = false });
        var back = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => browser.GetAsync($"/payments/{payment}/return/web")));
        Assert.All(back, b => Assert.Equal($"http://localhost:8081/pay/{id}?payment={payment}", b.Headers.Location!.ToString()));
        Assert.Equal(("Confirmed", false), await Mine(player, id));
        Assert.Equal(PaymentStatus.Completed, await StatusOf(payment));
        Assert.Equal(1500_00, await WithDb(db => db.Payments.Where(p => p.Id == payment).Select(p => p.AmountPaisa).SingleAsync()));

        var again = await player.PostAsJsonAsync($"/bookings/{id}/payments", new { gateway, client = "Web" });
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
    }

    [Theory]
    [InlineData("Khalti")]
    [InlineData("Esewa")]
    public async Task The_wrong_amount_or_a_broken_answer_never_confirms(string gateway)
    {
        var player = await LoggedIn(PlayerA);
        var id = await Hold(player, 18);
        var payment = await Pay(player, id, gateway);

        (_gateways.Paid, _gateways.AmountOff) = (true, 1);
        await player.PostAsync($"/payments/{payment}/check", null);
        _gateways.Down = true;
        Assert.Equal(HttpStatusCode.OK, (await player.PostAsync($"/payments/{payment}/check", null)).StatusCode);
        Assert.Equal("Held", (await Mine(player, id)).Status);
        Assert.Equal(PaymentStatus.Initiated, await StatusOf(payment));

        // Once it works again, a player who closed the page still gets their booking.
        (_gateways.Down, _gateways.AmountOff) = (false, 0);
        await SettleUnfinished();
        Assert.Equal("Confirmed", (await Mine(player, id)).Status);
    }

    [Fact]
    public async Task Paying_late_keeps_the_hour_if_it_is_still_free_and_is_refunded_if_not()
    {
        var (player, other, admin) = (await LoggedIn(PlayerA), await LoggedIn(PlayerB), await LoggedIn(Admin));
        var free = await Hold(player, 18);
        var taken = await Hold(player, 19);
        var (freePayment, takenPayment) = (await Pay(player, free, "Khalti"), await Pay(player, taken, "Esewa"));

        Clock.Now += TimeSpan.FromMinutes(31);
        Assert.Equal(HttpStatusCode.Created, (await Book(other, 19)).StatusCode);
        _gateways.Paid = true;
        await SettleUnfinished();

        Assert.Equal("Confirmed", (await Mine(player, free)).Status);
        Assert.Equal(PaymentStatus.Completed, await StatusOf(freePayment));
        Assert.Equal("Expired", (await Mine(player, taken)).Status);
        Assert.Equal(PaymentStatus.RefundDue, await StatusOf(takenPayment));

        var due = Assert.Single((await admin.GetFromJsonAsync<List<JsonElement>>("/admin/refunds"))!);
        Assert.Equal(takenPayment, due.GetProperty("id").GetGuid());
        Assert.Equal(HttpStatusCode.Forbidden, (await player.GetAsync("/admin/refunds")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/admin/refunds/{takenPayment}/done", null)).StatusCode);
        Assert.Equal(PaymentStatus.Refunded, await StatusOf(takenPayment));
    }

    [Fact]
    public async Task Paying_twice_or_after_cancelling_is_refunded()
    {
        var player = await LoggedIn(PlayerA);
        var twice = await Hold(player, 18);
        var (first, second) = (await Pay(player, twice, "Khalti"), await Pay(player, twice, "Esewa"));
        var cancelled = await Hold(player, 19);
        var late = await Pay(player, cancelled, "Khalti");
        await player.PostAsync($"/bookings/{cancelled}/cancel", null);

        _gateways.Paid = true;
        foreach (var payment in new[] { first, second, late }) await player.PostAsync($"/payments/{payment}/check", null);
        Assert.Equal(PaymentStatus.Completed, await StatusOf(first));
        Assert.Equal(PaymentStatus.RefundDue, await StatusOf(second));
        Assert.Equal(PaymentStatus.RefundDue, await StatusOf(late));
        Assert.Equal("Cancelled", (await Mine(player, cancelled)).Status);
    }

    [Fact]
    public async Task Paying_online_while_the_owner_accepts_ends_as_paid()
    {
        var (player, owner) = (await LoggedIn(PlayerA), await LoggedIn(Owner));
        var id = await Hold(player, 18);
        await Ask(player, id);
        var payment = await Pay(player, id, "Khalti");
        await owner.PostAsync($"/owner/bookings/{id}/accept", null);
        _gateways.Paid = true;
        await player.PostAsync($"/payments/{payment}/check", null);
        Assert.Equal(("Confirmed", false), await Mine(player, id));
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsync($"/owner/bookings/{id}/decline", null)).StatusCode); // paid, so not just undone
    }

    [Fact]
    public async Task Starting_payments_again_and_again_cannot_keep_an_hour()
    {
        var player = await LoggedIn(PlayerA);
        var id = await Hold(player, 18);
        for (var minute = 0; minute < 27; minute += 9)
        {
            await Pay(player, id, "Esewa");
            Clock.Now += TimeSpan.FromMinutes(9);
        }
        await Pay(player, id, "Esewa");
        Clock.Now += TimeSpan.FromMinutes(3);
        var refused = await player.PostAsJsonAsync($"/bookings/{id}/payments", new { gateway = "Esewa", client = "Web" });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await Book(await LoggedIn(PlayerB), 18)).StatusCode);
    }

    [Fact]
    public async Task A_gateway_that_is_down_or_has_no_key_is_reported()
    {
        var player = await LoggedIn(PlayerA);
        var id = await Hold(player, 18);
        _gateways.Down = true;
        Assert.Equal(HttpStatusCode.BadGateway, (await player.PostAsJsonAsync($"/bookings/{id}/payments", new { gateway = "Khalti", client = "Web" })).StatusCode);
        Assert.Equal("Held", (await Mine(player, id)).Status);

        var other = await LoggedIn(PlayerB);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsJsonAsync($"/bookings/{id}/payments", new { gateway = "Esewa", client = "Web" })).StatusCode);
    }

    [Fact]
    public void Signs_like_esewa_does()
    {
        // From eSewa's own example answer, with its public test key.
        const string message = "transaction_code=000AWEO,status=COMPLETE,total_amount=1000.0,transaction_uuid=250610-162413,product_code=EPAYTEST,"
            + "signed_field_names=transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names";
        Assert.Equal("62GcfZTmVkzhtUeh+QJ1AqiJrjoWWGof3U+eTPTZ7fA=", EsewaGateway.Sign(message, "8gBm/:&EnhH.1/q"));
    }

    [Fact]
    public async Task The_esewa_page_posts_a_signed_form()
    {
        var player = await LoggedIn(PlayerA);
        var payment = await Pay(player, await Hold(player, 18), "Esewa");
        var page = await Http.GetStringAsync($"/payments/{payment}/esewa/web");
        var signature = EsewaGateway.Sign($"total_amount=1500,transaction_uuid={payment},product_code=EPAYTEST", "8gBm/:&EnhH.1/q");
        Assert.Contains("action=\"https://rc-epay.esewa.com.np/api/epay/main/v2/form\"", page);
        Assert.Contains($"name=\"signature\" value=\"{WebUtility.HtmlEncode(signature)}\"", page);
        Assert.Contains($"name=\"success_url\" value=\"http://localhost/payments/{payment}/return/web\"", page);

        Clock.Now += TimeSpan.FromMinutes(10);
        Assert.Equal(HttpStatusCode.NotFound, (await Http.GetAsync($"/payments/{payment}/esewa/web")).StatusCode);
    }

    private static DateTimeOffset At(DateOnly date, int hour) => NepalTime.At(date, new TimeOnly(hour, 0)).ToUniversalTime();

    private static Task<HttpResponseMessage> Book(HttpClient player, int hour, DateOnly? date = null, Guid? court = null) =>
        player.PostAsJsonAsync("/bookings", new CreateBookingRequest(court ?? DevSeed.CourtAId, At(date ?? Tuesday, hour)));

    private static async Task<Guid> Hold(HttpClient player, int hour, DateOnly? date = null) => await IdOf(await Book(player, hour, date));

    private static Task<HttpResponseMessage> Ask(HttpClient player, Guid booking, string phone = "9800000000") =>
        player.PostAsJsonAsync($"/bookings/{booking}/pay-at-futsal", new { phone });

    private static async Task<Guid> Pay(HttpClient player, Guid booking, string gateway) =>
        await IdOf(await player.PostAsJsonAsync($"/bookings/{booking}/payments", new { gateway, client = "Web" }));

    private static async Task<Guid> IdOf(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private static async Task<(string Status, bool PayAtVenue)> Mine(HttpClient player, Guid id)
    {
        var booking = (await player.GetFromJsonAsync<List<JsonElement>>("/bookings/mine"))!.Single(b => b.GetProperty("id").GetGuid() == id);
        return (booking.GetProperty("status").GetString()!, booking.GetProperty("payAtVenue").GetBoolean());
    }

    private Task<PaymentStatus> StatusOf(Guid payment) => WithDb(db => db.Payments.Where(p => p.Id == payment).Select(p => p.Status).SingleAsync());

    private async Task SettleUnfinished()
    {
        await using var scope = App.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<PaymentService>().SettleUnfinishedAsync(default);
    }

    /// <summary>Answers like the gateways' documentation says. Khalti's own name for a payment holds the amount.</summary>
    private class FakeGateways : HttpMessageHandler
    {
        public bool Paid, Down;
        public int AmountOff;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            if (Down) return new(HttpStatusCode.ServiceUnavailable) { Content = new StringContent("<html>Down</html>") };
            object answer;
            if (request.RequestUri!.Host == "dev.khalti.com")
            {
                Assert.Equal("Key test-key", request.Headers.Authorization!.ToString());
                var body = await request.Content!.ReadFromJsonAsync<JsonElement>(ct);
                if (request.RequestUri.AbsolutePath == "/api/v2/epayment/initiate/")
                {
                    var name = $"{body.GetProperty("purchase_order_id").GetString()}|{body.GetProperty("amount").GetInt32()}";
                    answer = new { pidx = name, payment_url = $"https://test-pay.khalti.com/?pidx={name}", expires_in = 1800 };
                }
                else
                {
                    var name = body.GetProperty("pidx").GetString()!.Split('|');
                    answer = new
                    {
                        total_amount = int.Parse(name[1]) + AmountOff, status = Paid ? "Completed" : "Initiated",
                        transaction_id = Paid ? $"K-{name[0]}" : null, refunded = false,
                    };
                }
            }
            else
            {
                var query = System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query);
                answer = new
                {
                    product_code = query["product_code"], transaction_uuid = query["transaction_uuid"],
                    total_amount = decimal.Parse(query["total_amount"]!) + AmountOff + 0.0m,
                    status = Paid ? "COMPLETE" : "NOT_FOUND", ref_id = Paid ? $"E-{query["transaction_uuid"]}" : null,
                };
            }
            return new(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(answer), Encoding.UTF8, "application/json") };
        }
    }
}
