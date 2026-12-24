import { Hono } from "hono";
import type { Env } from "../lib/types";
import { jsonResponse, errorResponse, generateUUID, verifyWebhookSignature } from "../lib/utils";

const webhook = new Hono<{ Bindings: Env }>();

/**
 * POST /api/webhook/qvapay
 * Webhook de QvaPay cuando se paga una factura
 * Header: x-qvapay-signature (HMAC-SHA256)
 */
webhook.post("/qvapay", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-qvapay-signature");

  // Verificar firma HMAC-SHA256
  const valid = await verifyWebhookSignature(
    rawBody,
    signature || null,
    c.env.QVAPAY_WEBHOOK_SECRET
  );

  if (!valid) {
    console.error("[Webhook] Firma inválida");
    return errorResponse("Firma inválida", 401);
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return errorResponse("JSON inválido", 400);
  }

  // QvaPay envía diferentes estructuras; adaptamos
  const invoiceUuid =
    payload.uuid || payload.invoice_uuid || payload.data?.uuid || payload.invoice?.uuid;
  const status = payload.status || payload.data?.status || payload.invoice?.status;

  if (!invoiceUuid) {
    return errorResponse("invoice_uuid no encontrado en el payload", 400);
  }

  // Solo procesamos pagos exitosos
  if (status && !["paid", "completed", "success"].includes(String(status).toLowerCase())) {
    return jsonResponse({ ok: true, message: "Evento ignorado (no es pago)" });
  }

  // Buscar la orden
  const order = await c.env.DB.prepare(
    "SELECT * FROM orders WHERE qvapay_invoice_uuid = ?"
  )
    .bind(invoiceUuid)
    .first();

  if (!order) {
    console.error("[Webhook] Orden no encontrada para invoice:", invoiceUuid);
    return errorResponse("Orden no encontrada", 404);
  }

  const o = order as any;

  // Evitar procesar dos veces
  if (o.status !== "pending") {
    return jsonResponse({ ok: true, message: "Orden ya procesada" });
  }

  // Generar token de descarga
  const downloadToken = generateUUID();
  const expiryHours = 24; // se puede sacar del producto si se desea
  const expiresAt = new Date(Date.now() + expiryHours * 60 * 60 * 1000).toISOString();

  await c.env.DB.prepare(
    `
    UPDATE orders 
    SET status = 'paid',
        paid_at = datetime('now'),
        download_token = ?,
        download_expires_at = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `
  )
    .bind(downloadToken, expiresAt, o.id)
    .run();

  console.log(`[Webhook] Orden ${o.id} marcada como paid. Token: ${downloadToken}`);

  // Aquí podrías enviar notificación al comprador (Telegram, email, etc.)

  return jsonResponse({
    ok: true,
    order_id: o.id,
    download_token: downloadToken,
  });
});

export default webhook;
