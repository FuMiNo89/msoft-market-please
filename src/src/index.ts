/**
 * MSOFT Market Please – Cloudflare Worker
 * Marketplace de productos digitales con comisión 10%, entrega automática y payout al vendedor.
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { sellers } from './routes/sellers';
import { products } from './routes/products';
import { orders } from './routes/orders';
import { upload } from './routes/upload';
import { webhook } from './routes/webhook';
import { download } from './routes/download';
import { auth } from './routes/auth';

export type Env = {
  DB: D1Database;
  BUCKET: R2Bucket;
  APP_ID: string;
  APP_SECRET: string;
  COMMISSION_RATE: string;
  MAX_DOWNLOADS: string;
  DOWNLOAD_TTL_HOURS: string;
  APP_NAME: string;
};

const app = new Hono<{ Bindings: Env }>();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Init-Data'],
  })
);

app.get('/api/health', (c) =>
  c.json({
    status: 'ok',
    app: c.env.APP_NAME,
    time: new Date().toISOString(),
  })
);

app.route('/api/auth', auth);
app.route('/api/sellers', sellers);
app.route('/api/products', products);
app.route('/api/orders', orders);
app.route('/api/upload', upload);
app.route('/api/webhook', webhook);
app.route('/api/download', download);

app.get('/', async (c) => {
  return c.html(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MSOFT Market Please</title>
  <script src="https://cdn.qvapay.com/sdk.js"></script>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f0f0f; color: #eee; margin: 0; padding: 1rem; }
    h1 { color: #00d4aa; }
    button { background: #00d4aa; color: #000; border: none; padding: 0.75rem 1.5rem; border-radius: 8px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <h1>MSOFT Market Please</h1>
  <p>Marketplace de productos digitales</p>
  <button id="loginBtn">Entrar con QvaPay</button>
  <script>
    const Q = window.QvaPay;
    document.getElementById('loginBtn').onclick = async () => {
      try {
        const { init_data } = await Q.auth.requestLogin({ scopes: ['profile'] });
        const res = await fetch('/api/auth/login', { method: 'POST', body: init_data });
        const data = await res.json();
        if (data.user) {
          document.body.innerHTML = '<h1>Hola, ' + (data.user.name || data.user.username) + '</h1>';
        }
      } catch (e) {
        alert('Error: ' + e.message);
      }
    };
  </script>
</body>
</html>`);
});

app.notFound((c) => c.json({ error: 'Not Found' }, 404));

export default app;
