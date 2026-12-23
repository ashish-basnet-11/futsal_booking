using System.Security.Claims;
using Futsal.Api.Admin;
using Futsal.Api.Auth;
using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Payments;

public record StartPaymentRequest(PaymentGateway Gateway, ClientKind Client);

public static class PaymentEndpoints
{
    public const string RateLimit = "payments";

    public static void MapPaymentEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/payments/gateways", (PaymentService payments, IConfiguration config) =>
            new { Gateways = payments.Ready, Test = config.GetValue<bool>("Payments:Test") });

        app.MapPost("/bookings/{id:guid}/payments", async (
            Guid id, ClaimsPrincipal me, StartPaymentRequest request, HttpRequest http, IConfiguration config, IHostEnvironment env,
            PaymentService payments, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            if (!payments.Ready.Contains(request.Gateway)) return Results.Problem("That way of paying isn't available.", statusCode: 400);

            var userId = me.UserId();
            var booking = await db.Bookings.AsNoTracking().Include(b => b.Court).ThenInclude(c => c.Venue)
                .FirstOrDefaultAsync(b => b.Id == id && b.PlayerId == userId, ct);
            if (booking is null) return Results.Problem("Booking not found.", statusCode: 404);
            if (booking.Status == BookingStatus.Confirmed) return Results.Problem("This booking is already confirmed.", statusCode: 409);
            if (!await payments.ExtendHoldAsync(id, ct)) return Results.Problem("This hold ran out. Choose the hour again.", statusCode: 409);

            // Never taken from the request in production, where anyone could send another address.
            var apiUrl = config["Payments:PublicUrl"]?.TrimEnd('/')
                ?? (env.IsDevelopment() ? $"{http.Scheme}://{http.Host}" : throw new InvalidOperationException("Set Payments:PublicUrl to this API's address."));
            var client = request.Client == ClientKind.Web ? "web" : "phone";
            var started = await payments.StartAsync(booking, request.Gateway, apiUrl, payment => ReturnUrl(apiUrl, payment, client), ct);
            return started is { } s
                ? Results.Json(new { s.Id, s.Url }, statusCode: 201)
                : Results.Problem($"{request.Gateway} isn't answering. Try again, or pay another way.", statusCode: 502);
        }).RequireAuthorization().RequireRateLimiting(RateLimit);

        // eSewa only starts from a posted form. The player's browser opens this page, which posts it.
        app.MapGet("/payments/{id:guid}/esewa/{client}", async (
            Guid id, string client, HttpRequest http, IConfiguration config, PaymentService payments, AppDbContext db, TimeProvider clock, CancellationToken ct) =>
        {
            // Not once the hold is over, so nobody pays for an hour they can't have.
            var now = clock.GetUtcNow();
            var payment = await db.Payments.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id && p.Gateway == PaymentGateway.Esewa
                && p.Booking.Status == BookingStatus.Held && p.Booking.HoldExpiresAt > now, ct);
            if (payment is not { Status: PaymentStatus.Initiated } || client is not ("web" or "phone")) return PaymentNotFound();
            var apiUrl = config["Payments:PublicUrl"]?.TrimEnd('/') ?? $"{http.Scheme}://{http.Host}";
            return Html(((EsewaGateway)payments.Gateway(PaymentGateway.Esewa)).FormPage(payment, ReturnUrl(apiUrl, id, client)));
        });

        // Where gateways send the player back to. What they add to the address is ignored, because anyone can type it.
        app.MapGet("/payments/{id:guid}/return/{client}", async (
            Guid id, string client, IConfiguration config, PaymentService payments, CancellationToken ct) =>
        {
            var payment = await payments.SettleAsync(id, ct);
            if (payment is null) return PaymentNotFound();
            if (client == "web" && config.GetSection("Cors:Origins").Get<string[]>() is [var webApp, ..])
                return Results.Redirect($"{webApp}/pay/{payment.BookingId}?payment={id}");
            return Html(PaymentPages.Page(
                payment.Status is PaymentStatus.Completed ? "Paid and booked" : "Go back to the app",
                "<p>Close this page and open Futsal Booking to see your booking.</p>"));
        }).RequireRateLimiting(RateLimit);

        app.MapPost("/payments/{id:guid}/check", async (
            Guid id, ClaimsPrincipal me, PaymentService payments, AppDbContext db, CancellationToken ct) =>
        {
            var userId = me.UserId();
            if (!await db.Payments.AnyAsync(p => p.Id == id && p.Booking.PlayerId == userId, ct)) return PaymentNotFound();
            return Results.Ok(new { (await payments.SettleAsync(id, ct))!.Status });
        }).RequireAuthorization().RequireRateLimiting(RateLimit);

        var admin = app.MapGroup("/admin/refunds").RequireAuthorization(AdminEndpoints.Policy);

        admin.MapGet("/", async (AppDbContext db, CancellationToken ct) =>
            (await db.Payments.Where(p => p.Status == PaymentStatus.RefundDue).OrderBy(p => p.CreatedAt).Select(p => new
            {
                p.Id, p.Gateway, p.GatewayTransactionId, p.AmountPaisa, p.CreatedAt, VenueName = p.Booking.Court.Venue.Name,
                PlayerName = p.Booking.Player!.Name, PlayerEmail = p.Booking.Player.Email,
            }).ToListAsync(ct)).Select(p => new
            {
                p.Id, p.Gateway, p.GatewayTransactionId, p.AmountPaisa, PaidAt = NepalTime.ToLocal(p.CreatedAt), p.VenueName, p.PlayerName, p.PlayerEmail,
            }));

        // Only records it. The money itself is sent back in the gateway's own dashboard.
        admin.MapPost("/{id:guid}/done", async (Guid id, AppDbContext db, CancellationToken ct) =>
            await db.Payments.Where(p => p.Id == id && p.Status == PaymentStatus.RefundDue)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, PaymentStatus.Refunded), ct) == 1
                ? Results.NoContent() : PaymentNotFound());
    }

    private static string ReturnUrl(string apiUrl, Guid payment, string client) => $"{apiUrl}/payments/{payment}/return/{client}";
    private static IResult Html(string page) => Results.Content(page, "text/html; charset=utf-8");
    private static IResult PaymentNotFound() => Results.Problem("Payment not found.", statusCode: 404);
}
