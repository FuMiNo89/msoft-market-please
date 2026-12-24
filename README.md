# MSOFT Market Please

Marketplace de productos digitales para **QvaPay MiniApp**.

- Comisión: **10%**
- Escrow: **7 días** de retención antes del payout
- KYC obligatorio para recibir pagos
- Entrega automática con token UUID (24h / 3 descargas)
- URL de descarga vía R2 (stream)

---

## Stack

- Cloudflare Workers + Hono
- D1 (SQLite)
- R2 (archivos)
- QvaPay API (`/v2/create_invoice` + `/v2/transfer`)

---

## Estructura

```
src/
  index.ts          → Entry point + Cron
  cron/payout.ts    → Escrow 7 días + transfer
  lib/
    types.ts
    utils.ts        → HMAC, initData, helpers
    qvapay.ts       → createInvoice + transferToUser
  routes/
    auth.ts
    sellers.ts
    products.ts
    orders.ts
    upload.ts
    download.ts
    webhook.ts
migrations/
  0001_init.sql
public/             → (frontends embebidos en index.ts)
```

---

## Flujo de negocio

1. Comprador elige producto → `POST /api/orders` → crea orden + factura QvaPay
2. Frontend llama a QvaPay para pagar
3. Webhook `POST /api/webhook/qvapay` (firma HMAC) → status=`paid` + genera `download_token`
4. Comprador descarga → `GET /api/download/:token` → stream desde R2
5. Al alcanzar límite o expirar → status=`delivered` + suma 90% a `balance_pending`
6. Cron diario (08:00 UTC):
   - Órdenes `delivered` con > 7 días
   - Solo si el vendedor tiene `kyc_verified = 1`
   - Mueve a `balance_available`
   - Crea payout y llama a `/v2/transfer`
   - status=`completed`

---

## Desarrollo local

```bash
npm install
cp .dev.vars.example .dev.vars
# Rellenar secrets

wrangler d1 migrations apply msoft-market --local
wrangler dev
```

---

## Deploy

```bash
# 1. Crear D1 y R2 en dashboard
# 2. Poner database_id en wrangler.toml
# 3. Secrets
wrangler secret put QVAPAY_APP_ID
wrangler secret put QVAPAY_APP_SECRET
wrangler secret put QVAPAY_WEBHOOK_SECRET

# 4. Migrar y desplegar
wrangler d1 migrations apply msoft-market --remote
wrangler deploy
```

Ver **CHECKLIST.md** para la lista completa.

---

## Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | /api/auth/verify | Verificar initData |
| POST | /api/sellers | Crear tienda |
| GET | /api/sellers/me/:uuid | Panel vendedor |
| PATCH | /api/sellers/:id/kyc | Marcar KYC |
| GET/POST | /api/products | Listar / crear |
| POST | /api/orders | Crear orden + factura |
| POST | /api/upload | Subir archivo a R2 |
| GET | /api/download/:token | Descargar producto |
| POST | /api/webhook/qvapay | Webhook de pago |

---

## Notas importantes

- La App de QvaPay **debe tener `allowed_transfer` activo** o los payouts fallarán.
- El Cron corre todos los días a las 08:00 UTC.
- El dinero se retiene 7 días en `balance_pending` (protección anti-contracargos).
- Solo se hace payout si el vendedor tiene KYC verificado.
