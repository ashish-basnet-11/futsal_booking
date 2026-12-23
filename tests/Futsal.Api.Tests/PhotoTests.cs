using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Futsal.Api.Data;
using Futsal.Api.Photos;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;

namespace Futsal.Api.Tests;

public class PhotoTests() : ApiTest(new DateTimeOffset(2026, 1, 5, 4, 15, 0, TimeSpan.Zero))
{
    private const string Owner = "owner@example.com";

    [Fact]
    public async Task Owner_adds_arranges_and_removes_photos_that_everyone_can_see()
    {
        var owner = await LoggedIn(Owner);
        var venue = await VenueId();
        var first = await Added(owner, venue);
        var second = await Added(owner, venue);
        Assert.Equal([first, second], await Listed(venue));

        Assert.Equal(HttpStatusCode.NoContent, (await Arrange(owner, venue, second, first)).StatusCode);
        Assert.Equal([second, first], await Listed(venue));
        Assert.Equal(HttpStatusCode.Conflict, (await Arrange(owner, venue, second)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Arrange(owner, venue, second, second)).StatusCode);

        var seen = await Http.GetAsync($"/photos/{first}/small");
        Assert.Equal("image/jpeg", seen.Content.Headers.ContentType!.MediaType);
        Assert.Equal(HttpStatusCode.NotFound, (await Http.GetAsync($"/photos/{first}/huge")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/owner/photos/{second}")).StatusCode);
        Assert.Equal([first], await Listed(venue));
        Assert.Equal(HttpStatusCode.NotFound, (await Http.GetAsync($"/photos/{second}/large")).StatusCode);
        Assert.Equal(2, Directory.GetFiles(PhotoFolder).Length);
    }

    [Fact]
    public async Task Only_the_owner_or_an_admin_can_change_photos()
    {
        var owner = await LoggedIn(Owner);
        var player = await LoggedIn(PlayerA);
        var venue = await VenueId();
        var photo = await Added(owner, venue);

        Assert.Equal(HttpStatusCode.Unauthorized, (await Upload(Http, venue, Picture(40, 30))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Upload(player, venue, Picture(40, 30))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Arrange(player, venue, photo)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await player.DeleteAsync($"/owner/photos/{photo}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.DeleteAsync($"/admin/photos/{photo}")).StatusCode);
        Assert.Equal([photo], await Listed(venue));

        var admin = await LoggedIn(Admin);
        var review = await admin.GetFromJsonAsync<JsonElement>($"/admin/venues/{venue}");
        Assert.Equal(photo, review.GetProperty("photoIds")[0].GetGuid());
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/admin/photos/{photo}")).StatusCode);
        Assert.Empty(await Listed(venue));
    }

    [Fact]
    public async Task Uploads_at_the_same_moment_cannot_pass_the_limit()
    {
        var owner = await LoggedIn(Owner);
        var venue = await VenueId();
        var answers = await Task.WhenAll(Enumerable.Range(0, 9).Select(_ => Upload(owner, venue, Picture(40, 30))));

        Assert.Equal(PhotoEndpoints.MaxPhotos, answers.Count(a => a.StatusCode == HttpStatusCode.Created));
        Assert.Equal(4, answers.Count(a => a.StatusCode == HttpStatusCode.Conflict));
        Assert.Equal(PhotoEndpoints.MaxPhotos * 2, Directory.GetFiles(PhotoFolder).Length);
    }

    [Fact]
    public async Task Files_that_are_not_usable_photos_are_refused()
    {
        var owner = await LoggedIn(Owner);
        var venue = await VenueId();
        var whole = Picture(400, 300);

        Assert.Equal(HttpStatusCode.BadRequest, (await Upload(owner, venue, [])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Upload(owner, venue, "<svg onload='alert(1)'/>"u8.ToArray())).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Upload(owner, venue, whole[..(whole.Length / 2)])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Upload(owner, venue, ClaimsToBeHuge())).StatusCode);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await Upload(owner, venue, new byte[PhotoEndpoints.MaxBytes + 1])).StatusCode);
        Assert.Empty(await Listed(venue));
        Assert.Empty(Directory.GetFiles(PhotoFolder));
    }

    [Fact]
    public async Task Photos_are_turned_upright_shrunk_and_lose_their_hidden_details()
    {
        var owner = await LoggedIn(Owner);
        // Lying on its side with red on the left. Turned upright, red is at the top.
        var id = await Added(owner, await VenueId(), WithHiddenDetails(Picture(3000, 2000), orientation: 6, "27.7172 N 85.3240 E"));

        var bytes = await Http.GetByteArrayAsync($"/photos/{id}/large");
        using var large = SKBitmap.Decode(bytes);
        Assert.InRange(large.Height, 1590, PhotoProcessor.LargeSide);
        Assert.InRange(large.Width, 1060, 1070);
        Assert.True(large.GetPixel(500, 100).Red > 200);
        Assert.True(large.GetPixel(500, 1500).Blue > 200);
        Assert.DoesNotContain("27.7172", Encoding.Latin1.GetString(bytes));
        Assert.DoesNotContain("Exif", Encoding.Latin1.GetString(bytes));

        using var small = SKBitmap.Decode(await Http.GetByteArrayAsync($"/photos/{id}/small"));
        Assert.InRange(small.Height, 470, PhotoProcessor.SmallSide);
    }

    private Task<Guid> VenueId() => WithDb(db => db.Venues.Where(v => v.Name == "Demo Futsal").Select(v => v.Id).SingleAsync());

    private async Task<List<Guid>> Listed(Guid venue) =>
        (await Http.GetFromJsonAsync<List<JsonElement>>("/venues"))!.Single(v => v.GetProperty("id").GetGuid() == venue)
        .GetProperty("photoIds").EnumerateArray().Select(p => p.GetGuid()).ToList();

    private static Task<HttpResponseMessage> Upload(HttpClient client, Guid venue, byte[] photo) =>
        client.PostAsync($"/owner/venues/{venue}/photos", new ByteArrayContent(photo));

    private static async Task<Guid> Added(HttpClient client, Guid venue, byte[]? photo = null)
    {
        var response = await Upload(client, venue, photo ?? Picture(40, 30));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private static Task<HttpResponseMessage> Arrange(HttpClient client, Guid venue, params Guid[] photoIds) =>
        client.PutAsJsonAsync($"/owner/venues/{venue}/photos", new { photoIds });

    /// <summary>Left half red, right half blue.</summary>
    private static byte[] Picture(int width, int height)
    {
        using var surface = SKSurface.Create(new SKImageInfo(width, height));
        surface.Canvas.Clear(SKColors.Blue);
        using var red = new SKPaint { Color = SKColors.Red };
        surface.Canvas.DrawRect(0, 0, width / 2f, height, red);
        using var image = surface.Snapshot();
        using var jpeg = image.Encode(SKEncodedImageFormat.Jpeg, 90);
        return jpeg.ToArray();
    }

    /// <summary>Adds what a phone's camera adds: which way up it was held, and some text.</summary>
    private static byte[] WithHiddenDetails(byte[] jpeg, ushort orientation, string text)
    {
        var chars = Encoding.ASCII.GetBytes(text + "\0");
        var tiff = new byte[38 + chars.Length];
        "II"u8.CopyTo(tiff);
        void U16(int at, int value) => BinaryPrimitives.WriteUInt16LittleEndian(tiff.AsSpan(at), (ushort)value);
        void U32(int at, int value) => BinaryPrimitives.WriteUInt32LittleEndian(tiff.AsSpan(at), (uint)value);
        U16(2, 42); U32(4, 8); U16(8, 2);
        U16(10, 0x010E); U16(12, 2); U32(14, chars.Length); U32(18, 38);
        U16(22, 0x0112); U16(24, 3); U32(26, 1); U16(30, orientation);
        chars.CopyTo(tiff, 38);

        var length = 2 + 6 + tiff.Length;
        return [.. jpeg[..2], 0xFF, 0xE1, (byte)(length >> 8), (byte)length, .. "Exif\0\0"u8, .. tiff, .. jpeg[2..]];
    }

    /// <summary>A small picture whose header says 60000 by 60000.</summary>
    private static byte[] ClaimsToBeHuge()
    {
        var jpeg = Picture(40, 30);
        var frame = jpeg.AsSpan().IndexOf(new byte[] { 0xFF, 0xC0 });
        Assert.True(frame > 0);
        BinaryPrimitives.WriteUInt16BigEndian(jpeg.AsSpan(frame + 5), 60000);
        BinaryPrimitives.WriteUInt16BigEndian(jpeg.AsSpan(frame + 7), 60000);
        return jpeg;
    }
}
