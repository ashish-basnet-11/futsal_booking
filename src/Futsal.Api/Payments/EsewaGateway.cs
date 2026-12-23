using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Futsal.Api.Data;

namespace Futsal.Api.Payments;

/// <summary>
/// eSewa ePay v2. eSewa starts from a form that the player's browser posts, so StartAsync points to a page
/// of ours that posts it. We then ask eSewa's status service, so nothing the browser brings back is trusted.
/// </summary>
public class EsewaGateway(HttpClient http, IConfiguration config, TimeProvider clock, ILogger<EsewaGateway> logger) : IPaymentGateway
{
    // Until the player reaches eSewa, it doesn't know the payment. After this long, they never did.
    private static readonly TimeSpan GiveUpAfter = TimeSpan.FromHours(1);

    private readonly string? _formUrl = config["Payments:Esewa:FormUrl"];
    private readonly string? _statusUrl = config["Payments:Esewa:StatusUrl"];
    private readonly string? _product = config["Payments:Esewa:ProductCode"];
    private readonly string? _key = config["Payments:Esewa:SecretKey"];

    public PaymentGateway Kind => PaymentGateway.Esewa;
    public bool IsReady => new[] { _formUrl, _statusUrl, _product, _key }.All(v => !string.IsNullOrEmpty(v));

    public Task<PaymentStart?> StartAsync(Payment payment, string title, string apiUrl, string returnUrl, CancellationToken ct) =>
        Task.FromResult<PaymentStart?>(new($"{apiUrl}/payments/{payment.Id}/esewa/{returnUrl.Split('/')[^1]}"));

    /// <summary>The page that sends the player on to eSewa.</summary>
    public string FormPage(Payment payment, string returnUrl)
    {
        var total = Rupees(payment.AmountPaisa);
        var fields = new Dictionary<string, string>
        {
            ["amount"] = total,
            ["tax_amount"] = "0",
            ["product_service_charge"] = "0",
            ["product_delivery_charge"] = "0",
            ["total_amount"] = total,
            ["transaction_uuid"] = payment.Id.ToString(),
            ["product_code"] = _product!,
            ["success_url"] = returnUrl,
            ["failure_url"] = returnUrl,
            ["signed_field_names"] = "total_amount,transaction_uuid,product_code",
            ["signature"] = Sign($"total_amount={total},transaction_uuid={payment.Id},product_code={_product}", _key!),
        };
        var inputs = string.Concat(fields.Select(f => $"""<input type="hidden" name="{f.Key}" value="{WebUtility.HtmlEncode(f.Value)}">"""));
        return PaymentPages.Page("Going to eSewa",
            $"""<form method="post" action="{WebUtility.HtmlEncode(_formUrl)}">{inputs}<button>Continue to eSewa</button></form><script>document.forms[0].submit()</script>""");
    }

    public async Task<GatewayAnswer> CheckAsync(Payment payment, CancellationToken ct)
    {
        JsonElement answer;
        try
        {
            var url = $"{_statusUrl}?product_code={Uri.EscapeDataString(_product!)}&total_amount={Rupees(payment.AmountPaisa)}&transaction_uuid={payment.Id}";
            using var response = await http.GetAsync(url, ct);
            answer = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        }
        catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or OperationCanceledException or JsonException)
        {
            logger.LogWarning(e, "eSewa didn't answer properly.");
            return GatewayAnswer.Pending;
        }

        switch (Text(answer, "status"))
        {
            case "COMPLETE" when Text(answer, "ref_id") is { Length: > 0 } id
                && Text(answer, "transaction_uuid") == payment.Id.ToString()
                && decimal.TryParse(Text(answer, "total_amount"), NumberStyles.Number, CultureInfo.InvariantCulture, out var total)
                && total * 100 == payment.AmountPaisa:
                return new(GatewayOutcome.Paid, id);
            case "COMPLETE":
                logger.LogError("eSewa says payment {Payment} is complete, but the amount or transaction doesn't match.", payment.Id);
                return GatewayAnswer.Pending;
            case "CANCELED" or "FULL_REFUND":
                return GatewayAnswer.Failed;
            case "NOT_FOUND" when payment.CreatedAt < clock.GetUtcNow() - GiveUpAfter:
                return GatewayAnswer.Failed;
            default:
                return GatewayAnswer.Pending;
        }
    }

    public static string Sign(string message, string key) =>
        Convert.ToBase64String(HMACSHA256.HashData(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes(message)));

    private static string Rupees(int paisa) => (paisa / 100m).ToString(paisa % 100 == 0 ? "0" : "0.00", CultureInfo.InvariantCulture);

    /// <summary>Also reads numbers, because eSewa sends amounts as either.</summary>
    private static string? Text(JsonElement answer, string property) =>
        answer.ValueKind == JsonValueKind.Object && answer.TryGetProperty(property, out var value)
        && value.ValueKind is JsonValueKind.String or JsonValueKind.Number ? value.ToString() : null;
}
