namespace Futsal.Api;

public static class Geo
{
    /// <summary>Straight-line distance. Treats the ground as flat, which is accurate enough within a city.</summary>
    public static double Metres(double latitude1, double longitude1, double latitude2, double longitude2)
    {
        const double rad = Math.PI / 180;
        var x = (longitude2 - longitude1) * rad * Math.Cos((latitude1 + latitude2) / 2 * rad);
        var y = (latitude2 - latitude1) * rad;
        return Math.Sqrt(x * x + y * y) * 6_371_000;
    }
}
