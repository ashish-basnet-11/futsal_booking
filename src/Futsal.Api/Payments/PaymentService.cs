using Futsal.Api.Bookings;
using Futsal.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Futsal.Api.Payments;

public class PaymentService(
    AppDbContext db, BookingService bookings, IEnumerable<IPaymentGateway> gateways, TimeProvider clock, ILogger<PaymentService> logger)
{
    // Starting a payment gives time to finish it, but starting over and over can't keep an hour forever.
    private static readonly TimeSpan TimeToPay = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan LongestHold = TimeSpan.FromMinutes(30);
    // After this, an unfinished payment isn't asked about any more.
    private static readonly TimeSpan KeepAsking = TimeSpan.FromDays(3);

    public IEnumerable<PaymentGateway> Ready => gateways.Where(g => g.IsReady).Select(g => g.Kind);

    /// <summary>`returnUrl` makes the address the gateway sends the player back to.</summary>
    public async Task<(Guid Id, string Url)?> StartAsync(Booking booking, PaymentGateway kind, string apiUrl, Func<Guid, string> returnUrl, CancellationToken ct)
    {
        var payment = new Payment
        {
            Id = Guid.NewGuid(), BookingId = booking.Id, Gateway = kind, Status = PaymentStatus.Initiated,
            AmountPaisa = booking.PricePaisa, CreatedAt = clock.GetUtcNow(),
        };
        db.Payments.Add(payment);
        await db.SaveChangesAsync(ct);

        var title = $"{booking.Court.Venue.Name}, {booking.Court.Name}";
        var start = await Gateway(kind).StartAsync(payment, title, apiUrl, returnUrl(payment.Id), ct);
        if (start is null) payment.Status = PaymentStatus.Failed;
        else payment.GatewayReference = start.Reference;
        await db.SaveChangesAsync(ct);
        return start is null ? null : (payment.Id, start.Url);
    }

    /// <summary>Gives the player time to pay. False if the hold is over.</summary>
    public async Task<bool> ExtendHoldAsync(Guid bookingId, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var latest = await db.Bookings.Where(b => b.Id == bookingId).Select(b => b.CreatedAt).SingleAsync(ct) + LongestHold;
        var until = now + TimeToPay < latest ? now + TimeToPay : latest;
        return await db.Bookings.Where(b => b.Id == bookingId && b.Status == BookingStatus.Held && b.HoldExpiresAt > now)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.HoldExpiresAt, b => b.HoldExpiresAt > until ? b.HoldExpiresAt : until), ct) == 1;
    }

    /// <summary>
    /// Asks the gateway how a payment went and acts on it. Safe to call any number of times and at the same
    /// moment: only the first call that finds it finished changes anything.
    /// </summary>
    public async Task<Payment?> SettleAsync(Guid id, CancellationToken ct)
    {
        var seen = await db.Payments.AsNoTracking().Include(p => p.Booking).FirstOrDefaultAsync(p => p.Id == id, ct);
        if (seen is not { Status: PaymentStatus.Initiated }) return seen;

        // Asked before locking anything, because the gateway can be slow.
        var answer = await Gateway(seen.Gateway).CheckAsync(seen, ct);
        if (answer.Outcome == GatewayOutcome.Pending) return seen;

        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await bookings.LockForPaymentAsync(seen.Booking.CourtId, seen.BookingId, ct);
        var payment = await db.Payments.Include(p => p.Booking).SingleAsync(p => p.Id == id, ct);
        if (payment.Status != PaymentStatus.Initiated) return payment;

        if (answer.Outcome == GatewayOutcome.Failed)
        {
            payment.Status = PaymentStatus.Failed;
        }
        else
        {
            payment.GatewayTransactionId = answer.TransactionId;
            payment.Status = await bookings.ConfirmPaidAsync(payment.Booking, ct) ? PaymentStatus.Completed : PaymentStatus.RefundDue;
            if (payment.Status == PaymentStatus.RefundDue)
                logger.LogWarning("Payment {Payment} went through, but its booking couldn't be kept. It has to be refunded.", id);
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return payment;
    }

    /// <summary>For players who paid but never came back to the app, for example because their battery died.</summary>
    public async Task SettleUnfinishedAsync(CancellationToken ct)
    {
        var since = clock.GetUtcNow() - KeepAsking;
        var ready = Ready.ToList();
        var ids = await db.Payments.Where(p => p.Status == PaymentStatus.Initiated && p.CreatedAt > since && ready.Contains(p.Gateway))
            .OrderByDescending(p => p.CreatedAt).Select(p => p.Id).ToListAsync(ct);
        foreach (var id in ids)
        {
            try
            {
                await SettleAsync(id, ct);
            }
            catch (Exception e) when (!ct.IsCancellationRequested)
            {
                logger.LogError(e, "Couldn't settle payment {Payment}.", id); // The others still get their turn.
            }
        }
    }

    public IPaymentGateway Gateway(PaymentGateway kind) => gateways.Single(g => g.Kind == kind);
}

/// <summary>Looks at unfinished payments every minute.</summary>
public class PaymentChecker(IServiceScopeFactory scopes, ILogger<PaymentChecker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        while (await timer.WaitForNextTickAsync(stop))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<PaymentService>().SettleUnfinishedAsync(stop);
            }
            catch (Exception e) when (!stop.IsCancellationRequested)
            {
                logger.LogError(e, "Couldn't look at unfinished payments.");
            }
        }
    }
}
