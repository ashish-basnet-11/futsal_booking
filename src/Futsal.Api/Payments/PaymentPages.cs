namespace Futsal.Api.Payments;

/// <summary>The few pages a player sees between our app and a payment gateway.</summary>
public static class PaymentPages
{
    public static string Page(string title, string body) => $$"""
        <!doctype html>
        <html lang="en">
        <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>{{title}}</title>
        <style>
        body { margin: 0; min-height: 100vh; display: grid; place-content: center; justify-items: center; gap: 16px; padding: 24px; box-sizing: border-box;
               text-align: center; font: 17px/1.4 system-ui, sans-serif; color: #14213D; background: #EEF1F6 }
        h1 { margin: 0; font-size: 28px }
        p { margin: 0 }
        button { font: 600 17px system-ui, sans-serif; color: inherit; background: #FF8A1F; border: 0; border-radius: 6px; padding: 14px 20px }
        </style>
        </head>
        <body><h1>{{title}}</h1>{{body}}</body>
        </html>
        """;
}
