using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Futsal.Api.Bookings;
using Futsal.Api.Places;
using Microsoft.Extensions.DependencyInjection;

namespace Futsal.Api.Tests;

public class PlaceTests() : ApiTest(NepalTime.At(new DateOnly(2026, 1, 5), new TimeOnly(10, 0)))
{
    private readonly FakePhoton _photon = new();

    protected override void Configure(IServiceCollection services) =>
        services.AddHttpClient<PlaceSearch>().ConfigurePrimaryHttpMessageHandler(() => _photon);

    [Fact]
    public async Task Finds_places_in_nepal_and_remembers_the_answer()
    {
        var a = await LoggedIn(PlayerA);
        var places = (await a.GetFromJsonAsync<List<JsonElement>>("/places?q=Royal%20Futsal"))!;

        Assert.Equal(["Royal Futsal", "Royal Marg"], places.Select(p => p.GetProperty("name").GetString())); // no India, no repeats
        Assert.Equal("Bulbule Marg, Kathmandu-10, Kathmandu", places[0].GetProperty("address").GetString());
        Assert.Equal(27.69, places[0].GetProperty("latitude").GetDouble());
        Assert.Equal(85.33, places[0].GetProperty("longitude").GetDouble());
        Assert.True(places[0].GetProperty("isVenue").GetBoolean());
        Assert.False(places[1].GetProperty("isVenue").GetBoolean());

        await a.GetAsync("/places?q=royal%20futsal%20");
        Assert.Equal(1, _photon.Requests);
    }

    [Fact]
    public async Task Needs_a_login_and_a_real_search()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await Http.GetAsync("/places?q=royal")).StatusCode);
        var a = await LoggedIn(PlayerA);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.GetAsync("/places?q=ro")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.GetAsync("/places")).StatusCode);
        Assert.Equal(0, _photon.Requests);
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, "")]
    [InlineData(HttpStatusCode.OK, "<html>Down for maintenance</html>")]
    [InlineData(HttpStatusCode.OK, "{}")]
    public async Task A_broken_search_says_so_and_is_not_remembered(HttpStatusCode status, string body)
    {
        var a = await LoggedIn(PlayerA);
        (_photon.Status, _photon.Body) = (status, body);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await a.GetAsync("/places?q=royal")).StatusCode);

        (_photon.Status, _photon.Body) = (HttpStatusCode.OK, FakePhoton.Royal);
        Assert.Equal(HttpStatusCode.OK, (await a.GetAsync("/places?q=royal")).StatusCode);
    }

    [Fact]
    public async Task One_account_cannot_flood_the_search()
    {
        var a = await LoggedIn(PlayerA);
        var answers = await Task.WhenAll(Enumerable.Range(0, 25).Select(i => a.GetAsync($"/places?q=place{i}")));
        Assert.Contains(answers, r => r.StatusCode == HttpStatusCode.TooManyRequests);

        var b = await LoggedIn(PlayerB);
        Assert.Equal(HttpStatusCode.OK, (await b.GetAsync("/places?q=royal")).StatusCode); // others aren't affected
    }

    private class FakePhoton : HttpMessageHandler
    {
        public const string Royal = """
            {"features":[
              {"properties":{"name":"Royal Futsal","osm_value":"pitch","countrycode":"NP","street":"Bulbule Marg","district":"Kathmandu-10","city":"Kathmandu"},"geometry":{"coordinates":[85.33,27.69]}},
              {"properties":{"name":"Royal Futsal","osm_value":"pitch","countrycode":"IN","city":"Lucknow"},"geometry":{"coordinates":[80.9,26.9]}},
              {"properties":{"osm_value":"house","countrycode":"NP"},"geometry":{"coordinates":[85.3,27.7]}},
              {"properties":{"name":"Royal Marg","osm_value":"residential","countrycode":"NP","city":"Lalitpur"},"geometry":{"coordinates":[85.31,27.67]}},
              {"properties":{"name":"Royal Marg","osm_value":"residential","countrycode":"NP","city":"Lalitpur"},"geometry":{"coordinates":[85.32,27.68]}}
            ]}
            """;

        public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;
        public string Body { get; set; } = Royal;
        public int Requests;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Interlocked.Increment(ref Requests);
            return Task.FromResult(new HttpResponseMessage(Status) { Content = new StringContent(Body, Encoding.UTF8, "application/json") });
        }
    }
}
