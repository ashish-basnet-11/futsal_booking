using SkiaSharp;

namespace Futsal.Api.Photos;

/// <summary>
/// Turns an upload into new JPEG files. Only the picture itself is copied, so hidden details such as
/// where it was taken are left behind, and so is anything that isn't a picture.
/// </summary>
public static class PhotoProcessor
{
    public const int LargeSide = 1600;
    public const int SmallSide = 480;

    // A tiny file can claim to be an enormous picture, which would fill the server's memory.
    private const long MaxPixels = 64_000_000;
    private const long MaxDecodedPixels = 25_000_000;

    // Large pictures need a lot of memory, so one at a time.
    private static readonly SemaphoreSlim OneAtATime = new(1);

    public record Result(byte[] Large, byte[] Small);

    /// <summary>Null if this isn't a picture we can read.</summary>
    public static async Task<Result?> ProcessAsync(byte[] upload, CancellationToken ct)
    {
        await OneAtATime.WaitAsync(ct);
        try
        {
            return await Task.Run(() => Process(upload), ct);
        }
        finally
        {
            OneAtATime.Release();
        }
    }

    private static Result? Process(byte[] upload)
    {
        using var data = SKData.CreateCopy(upload);
        using var codec = SKCodec.Create(data);
        if (codec?.EncodedFormat is not (SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Png or SKEncodedImageFormat.Webp)) return null;
        if ((long)codec.Info.Width * codec.Info.Height > MaxPixels) return null;

        // JPEGs can be read at some smaller sizes, which saves most of the memory. This takes the smallest that is still sharp.
        var size = Enumerable.Range(1, 8).Select(eighths => codec.GetScaledDimensions(eighths / 8f))
            .FirstOrDefault(s => Math.Max(s.Width, s.Height) >= LargeSide, codec.Info.Size);
        if ((long)size.Width * size.Height > MaxDecodedPixels) return null;

        using var srgb = SKColorSpace.CreateSrgb();
        using var decoded = new SKBitmap(new SKImageInfo(size.Width, size.Height, SKColorType.Rgba8888, SKAlphaType.Premul, srgb));
        if (codec.GetPixels(decoded.Info, decoded.GetPixels()) != SKCodecResult.Success) return null;

        using var picture = SKImage.FromBitmap(decoded);
        return new Result(Draw(picture, codec.EncodedOrigin, LargeSide), Draw(picture, codec.EncodedOrigin, SmallSide));
    }

    private static byte[] Draw(SKImage picture, SKEncodedOrigin origin, int maxSide)
    {
        var scale = Math.Min(1f, (float)maxSide / Math.Max(picture.Width, picture.Height));
        var (w, h) = (Math.Max(1, (int)(picture.Width * scale)), Math.Max(1, (int)(picture.Height * scale)));
        var sideways = origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;

        using var srgb = SKColorSpace.CreateSrgb();
        using var surface = SKSurface.Create(new SKImageInfo(sideways ? h : w, sideways ? w : h, SKColorType.Rgba8888, SKAlphaType.Premul, srgb));
        var canvas = surface.Canvas;
        canvas.Clear(SKColors.White); // JPEG has no transparency.
        canvas.Concat(Upright(origin, w, h));
        canvas.DrawImage(picture, new SKRect(0, 0, w, h), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));

        using var drawn = surface.Snapshot();
        using var jpeg = drawn.Encode(SKEncodedImageFormat.Jpeg, 82);
        return jpeg.ToArray();
    }

    /// <summary>Phones save photos as the camera was held, with a note on how to turn them. This does the turning.</summary>
    private static SKMatrix Upright(SKEncodedOrigin origin, float w, float h) => origin switch
    {
        SKEncodedOrigin.TopRight => new SKMatrix(-1, 0, w, 0, 1, 0, 0, 0, 1),
        SKEncodedOrigin.BottomRight => new SKMatrix(-1, 0, w, 0, -1, h, 0, 0, 1),
        SKEncodedOrigin.BottomLeft => new SKMatrix(1, 0, 0, 0, -1, h, 0, 0, 1),
        SKEncodedOrigin.LeftTop => new SKMatrix(0, 1, 0, 1, 0, 0, 0, 0, 1),
        SKEncodedOrigin.RightTop => new SKMatrix(0, -1, h, 1, 0, 0, 0, 0, 1),
        SKEncodedOrigin.RightBottom => new SKMatrix(0, -1, h, -1, 0, w, 0, 0, 1),
        SKEncodedOrigin.LeftBottom => new SKMatrix(0, 1, 0, -1, 0, w, 0, 0, 1),
        _ => SKMatrix.Identity,
    };
}
