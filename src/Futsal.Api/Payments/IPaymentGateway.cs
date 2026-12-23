using Futsal.Api.Data;

namespace Futsal.Api.Payments;

public enum GatewayOutcome { Pending, Paid, Failed }

/// <summary>What the gateway itself says about a payment. TransactionId is only filled in when it's paid.</summary>
public record GatewayAnswer(GatewayOutcome Outcome, string? TransactionId = null)
{
    public static readonly GatewayAnswer Pending = new(GatewayOutcome.Pending);
    public static readonly GatewayAnswer Failed = new(GatewayOutcome.Failed);
}

/// <summary>Where the player goes to pay. Reference is the gateway's own name for the payment, if it has one.</summary>
public record PaymentStart(string Url, string? Reference = null);

public interface IPaymentGateway
{
    PaymentGateway Kind { get; }

    /// <summary>False until its keys are set, so players aren't offered something that can't work.</summary>
    bool IsReady { get; }

    /// <summary>Null if the gateway didn't accept the payment. `apiUrl` is this API's address as the player's browser sees it.</summary>
    Task<PaymentStart?> StartAsync(Payment payment, string title, string apiUrl, string returnUrl, CancellationToken ct);

    /// <summary>Asks the gateway. An answer that is missing or unclear counts as pending, never as paid.</summary>
    Task<GatewayAnswer> CheckAsync(Payment payment, CancellationToken ct);
}
