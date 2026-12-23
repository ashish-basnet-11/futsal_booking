// Stands in for the test servers of eSewa and Khalti when those can't be reached. It never touches money.
// Only compose.practice.yaml starts it. It answers in the format the gateways document, and keeps
// payments in memory, so restarting it forgets them.
import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const ESEWA_KEY = '8gBm/:&EnhH.1/q'; // eSewa's shared test key, the same as in appsettings.Development.json
const payments = new Map();

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>
body { margin: 0; min-height: 100vh; box-sizing: border-box; padding: 24px; display: grid; place-content: center; gap: 14px;
       font: 17px/1.4 system-ui, sans-serif; color: #14213D; background: #EEF1F6 }
h1, p { margin: 0; max-width: 24em } h1 { font-size: 28px } form { display: grid; gap: 10px }
button { font: 600 17px system-ui, sans-serif; color: inherit; background: #fff; border: 1px solid #14213D; border-radius: 6px; padding: 14px 20px }
button:first-child { background: #FF8A1F; border-color: #FF8A1F }
</style><h1>${title}</h1>${body}</html>`;

/** `choices` are the answers our API will get when it asks about this payment. */
const choose = (id, gateway, rupees, choices) => page('Practice payment', `
<p>This is not ${gateway}. It stands in for ${gateway}’s test server, and no money moves.</p>
<p><strong>Rs ${escape(rupees)}</strong></p>
<form method="post" action="/finish/${encodeURIComponent(id)}">
${choices.map(([label, status]) => `<button name="status" value="${status}">${label}</button>`).join('')}</form>`);

createServer(async (request, response) => {
  const send = (code, type, body) => response.writeHead(code, { 'content-type': type }).end(body);
  const json = (body, code = 200) => send(code, 'application/json', JSON.stringify(body));
  const html = (body, code = 200) => send(code, 'text/html; charset=utf-8', body);
  try {
    let body = '';
    for await (const chunk of request) body += chunk;
    const url = new URL(request.url, 'http://localhost');
    const query = url.searchParams;

    if (url.pathname === '/khalti/epayment/initiate/') {
      const { amount, return_url, purchase_order_id } = JSON.parse(body);
      const pidx = randomUUID();
      payments.set(pidx, { amount, return_url, purchase_order_id, status: 'Initiated' });
      return json({ pidx, payment_url: `${process.env.PUBLIC_URL}/khalti/pay?pidx=${pidx}`, expires_in: 1800 });
    }
    if (url.pathname === '/khalti/pay' && payments.has(query.get('pidx'))) {
      return html(choose(query.get('pidx'), 'Khalti', payments.get(query.get('pidx')).amount / 100,
        [['Pay', 'Completed'], ['Cancel', 'User canceled'], ['Leave it unfinished', 'Pending']]));
    }
    if (url.pathname === '/khalti/epayment/lookup/') {
      const { pidx } = JSON.parse(body);
      const payment = payments.get(pidx);
      if (!payment) return json({ detail: 'Not found.', error_key: 'validation_error' }, 404);
      return json({
        pidx, total_amount: payment.amount, status: payment.status, fee: 0, refunded: false,
        transaction_id: payment.status === 'Completed' ? `PRACTICE-${pidx}` : null,
      }, payment.status === 'User canceled' ? 400 : 200);
    }

    if (url.pathname === '/esewa/form') {
      const form = Object.fromEntries(new URLSearchParams(body));
      const message = (form.signed_field_names ?? '').split(',').map((name) => `${name}=${form[name]}`).join(',');
      if (createHmac('sha256', ESEWA_KEY).update(message).digest('base64') !== form.signature) {
        return html(page('Wrong signature', '<p>eSewa would refuse this payment.</p>'), 400);
      }
      const { total_amount, transaction_uuid, product_code, success_url, failure_url } = form;
      payments.set(transaction_uuid, { total_amount, product_code, success_url, failure_url, status: 'PENDING' });
      return html(choose(transaction_uuid, 'eSewa', total_amount, [['Pay', 'COMPLETE'], ['Cancel', 'CANCELED'], ['Leave it unfinished', 'PENDING']]));
    }
    if (url.pathname === '/esewa/status') {
      const id = query.get('transaction_uuid');
      const payment = payments.get(id);
      if (!payment) return json({ product_code: query.get('product_code'), transaction_uuid: id, total_amount: 0, status: 'NOT_FOUND', ref_id: null });
      return json({
        product_code: payment.product_code, transaction_uuid: id, total_amount: Number(payment.total_amount), status: payment.status,
        ref_id: payment.status === 'COMPLETE' ? `PRACTICE-${id}` : null,
      });
    }

    const id = decodeURIComponent(url.pathname.match(/^\/finish\/(.+)$/)?.[1] ?? '');
    if (request.method === 'POST' && payments.has(id)) {
      const payment = payments.get(id);
      payment.status = new URLSearchParams(body).get('status');
      const back = payment.return_url ?? (payment.status === 'COMPLETE' ? payment.success_url : payment.failure_url);
      return response.writeHead(303, { location: back }).end();
    }
    return html(page('Nothing here', '<p>Start a payment in the app first.</p>'), 404);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) json({ detail: 'Bad request.' }, 400);
  }
}).listen(5090, '0.0.0.0', () => console.log('Practice gateways are ready.'));
