import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Env } from "./lib/types";
import { handlePayoutCron } from "./cron/payout";

import auth from "./routes/auth";
import sellers from "./routes/sellers";
import products from "./routes/products";
import orders from "./routes/orders";
import upload from "./routes/upload";
import download from "./routes/download";
import webhook from "./routes/webhook";

const app = new Hono<{ Bindings: Env }>();

// CORS
app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  })
);

// Health check
app.get("/", (c) => {
  return c.json({
    name: "MSOFT Market Please",
    version: "1.0.0",
    status: "ok",
  });
});

// Rutas API
app.route("/api/auth", auth);
app.route("/api/sellers", sellers);
app.route("/api/products", products);
app.route("/api/orders", orders);
app.route("/api/upload", upload);
app.route("/api/download", download);
app.route("/api/webhook", webhook);

// Servir frontends estáticos simples
app.get("/buyer", async (c) => {
  return c.html(await getBuyerHTML());
});

app.get("/seller", async (c) => {
  return c.html(await getSellerHTML());
});

// Cron handler
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    return app.fetch(request, env, ctx);
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(handlePayoutCron(env));
  },
};

// ========== Frontends mínimos (inline) ==========

async function getBuyerHTML() {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MSOFT Market - Comprar</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f0f0f; color: #eee; padding: 20px; }
    h1 { margin-bottom: 16px; font-size: 1.4rem; }
    .card { background: #1a1a1a; border-radius: 12px; padding: 16px; margin-bottom: 12px; }
    .price { color: #4ade80; font-weight: 600; }
    button { background: #3b82f6; color: white; border: none; padding: 10px 16px; border-radius: 8px; cursor: pointer; width: 100%; margin-top: 8px; }
    button:disabled { opacity: 0.5; }
    .status { margin-top: 12px; font-size: 0.9rem; color: #aaa; }
  </style>
</head>
<body>
  <h1>MSOFT Market</h1>
  <div id="products">Cargando productos...</div>
  <div class="status" id="status"></div>

  <script>
    const API = location.origin;

    async function loadProducts() {
      const res = await fetch(API + '/api/products');
      const data = await res.json();
      const el = document.getElementById('products');
      if (!data.products?.length) {
        el.innerHTML = '<p>No hay productos disponibles</p>';
        return;
      }
      el.innerHTML = data.products.map(p => \`
        <div class="card">
          <strong>\${p.title}</strong>
          <div class="price">\${p.price} QUSD</div>
          <p style="font-size:0.85rem;color:#aaa;margin-top:4px">\${p.store_name || ''}</p>
          <button onclick="buy(\${p.id})">Comprar</button>
        </div>
      \`).join('');
    }

    async function buy(productId) {
      const buyerUuid = prompt('Tu QvaPay UUID:');
      if (!buyerUuid) return;

      document.getElementById('status').textContent = 'Creando orden...';
      const res = await fetch(API + '/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: productId, buyer_qvapay_uuid: buyerUuid })
      });
      const data = await res.json();
      if (!data.ok) {
        document.getElementById('status').textContent = 'Error: ' + (data.error || 'desconocido');
        return;
      }
      document.getElementById('status').textContent = 'Orden creada. Abre el pago en QvaPay...';
      if (data.payment_url) {
        window.open(data.payment_url, '_blank');
      } else {
        alert('Invoice: ' + data.invoice_uuid + '\\nUsa la App de QvaPay para pagar.');
      }
    }

    loadProducts();
  </script>
</body>
</html>`;
}

async function getSellerHTML() {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MSOFT Market - Panel Vendedor</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f0f0f; color: #eee; padding: 20px; }
    h1 { margin-bottom: 16px; font-size: 1.4rem; }
    .card { background: #1a1a1a; border-radius: 12px; padding: 16px; margin-bottom: 12px; }
    input, textarea { width: 100%; padding: 10px; border-radius: 8px; border: 1px solid #333; background: #111; color: #eee; margin-bottom: 8px; }
    button { background: #3b82f6; color: white; border: none; padding: 10px 16px; border-radius: 8px; cursor: pointer; width: 100%; }
    .balance { font-size: 1.2rem; color: #4ade80; }
    .label { font-size: 0.8rem; color: #888; }
  </style>
</head>
<body>
  <h1>Panel Vendedor</h1>
  
  <div class="card">
    <div class="label">Tu QvaPay UUID</div>
    <input id="uuid" placeholder="uuid..." />
    <button onclick="loadSeller()">Cargar mi tienda</button>
  </div>

  <div id="seller-info" style="display:none" class="card">
    <div class="label">Tienda</div>
    <div id="store-name"></div>
    <div class="label" style="margin-top:12px">Balance pendiente (escrow)</div>
    <div class="balance" id="pending">0</div>
    <div class="label" style="margin-top:8px">Balance disponible</div>
    <div class="balance" id="available">0</div>
    <div class="label" style="margin-top:8px">KYC</div>
    <div id="kyc"></div>
  </div>

  <div class="card" style="margin-top:16px">
    <h3 style="margin-bottom:8px">Crear producto</h3>
    <input id="title" placeholder="Título" />
    <textarea id="desc" placeholder="Descripción" rows="3"></textarea>
    <input id="price" type="number" step="0.01" placeholder="Precio (QUSD)" />
    <input id="filekey" placeholder="file_key (después de subir)" />
    <button onclick="createProduct()">Publicar</button>
  </div>

  <script>
    const API = location.origin;
    let sellerId = null;

    async function loadSeller() {
      const uuid = document.getElementById('uuid').value.trim();
      if (!uuid) return alert('Escribe tu UUID');
      const res = await fetch(API + '/api/sellers/me/' + uuid);
      const data = await res.json();
      if (!data.ok) return alert(data.error || 'Error');
      const s = data.seller;
      sellerId = s.id;
      document.getElementById('seller-info').style.display = 'block';
      document.getElementById('store-name').textContent = s.store_name;
      document.getElementById('pending').textContent = s.balance_pending.toFixed(2) + ' QUSD';
      document.getElementById('available').textContent = s.balance_available.toFixed(2) + ' QUSD';
      document.getElementById('kyc').textContent = s.kyc_verified ? '✅ Verificado' : '❌ Pendiente';
    }

    async function createProduct() {
      if (!sellerId) return alert('Primero carga tu tienda');
      const body = {
        seller_id: sellerId,
        title: document.getElementById('title').value,
        description: document.getElementById('desc').value,
        price: parseFloat(document.getElementById('price').value),
        file_key: document.getElementById('filekey').value
      };
      const res = await fetch(API + '/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (data.ok) {
        alert('Producto creado: #' + data.product.id);
      } else {
        alert(data.error || 'Error');
      }
    }
  </script>
</body>
</html>`;
}
