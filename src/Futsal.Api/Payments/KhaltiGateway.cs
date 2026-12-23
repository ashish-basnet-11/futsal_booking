using System.Net.Http.Headers;
using System.Text.Json;
using Futsal.Api.Data;

namespace Futsal.Api.Payments;

/// <summary>Khalti web checkout: https://docs.khalti.com/khalti-epayment/</summary>
public class KhaltiGateway(HttpClient http, IConfiguration config, ILogger<KhaltiGateway> logger) : IPaymentGateway
{
    private readonly string? _url = config["Payments:Khalti:Url"];
    private readonly string? _key = config["Payments:Khalti:SecretKey"];

    public PaymentGateway Kind => PaymentGateway.Khalti;
    public bool IsReady => !string.IsNullOrEmpty(_url) && !string.IsNullOrEmpty(_key);

    public async Task<PaymentStart?> StartAsync(Payment payment, string title, string apiUrl, string returnUrl, CancellationToken ct)
    {
        var answer = await PostAsync("epayment/initiate/", new
        {
            return_url = returnUrl,
            website_url = apiUrl,
            amount = payment.AmountPaisa,
            purchase_order_id = payment.Id.ToString(),
            purchase_order_name = title,
        }, ct);
        return Text(answer, "pidx") is { } pidx && Text(answer, "payment_url") is { } url ? new(url, pidx) : null;
    }

    public async Task<GatewayAnswer> CheckAsync(Payment payment, CancellationToken ct)
    {
        if (payment.GatewayReference is null) return GatewayAnswer.Failed; // It never started.

        // Expired and cancelled payments answer with an error code, but still say so in the body.
        var answer = await PostAsync("epayment/lookup/", new { pidx = payment.GatewayReference }, ct);
        switch (Text(answer, "status"))
        {
            case "Completed" when Text(answer, "transaction_id") is { } id
                && answer!.Value.TryGetProperty("total_amount", out var total) && total.TryGetInt32(out var paisa) && paisa == payment.AmountPaisa:
                return new(GatewayOutcome.Paid, id);
            case "Completed":
                logger.LogError("Khalti says payment {Payment} is complete, but the amount or transaction doesn't match.", payment.Id);
                return GatewayAnswer.Pending;
            case "Expired" or "User canceled" or "Refunded":
                return GatewayAnswer.Failed;
            default:
                return GatewayAnswer.Pending;
        }
    }

    private async Task<JsonElement?> PostAsync(string path, object body, CancellationToken ct)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, _url + path) { Content = JsonContent.Create(body) };
            request.Headers.Authorization = new AuthenticationHeaderValue("Key", _key);
            using var response = await http.SendAsync(request, ct);
            var answer = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            if (!response.IsSuccessStatusCode) logger.LogWarning("Khalti answered {Status} to {Path}: {Answer}", (int)response.StatusCode, path, answer);
            return answer;
        }
        catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or OperationCanceledException or JsonException)
        {
            logger.LogWarning(e, "Khalti didn't answer properly.");
            return null;
        }
    }

    private static string? Text(JsonElement? answer, string property) =>
        answer is { ValueKind: JsonValueKind.Object } a && a.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
        && value.GetString() is { Length: > 0 } text ? text : null;
}
