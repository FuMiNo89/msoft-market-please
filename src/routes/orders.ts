import { Hono } from "hono";
import type { Env } from "../lib/types";
import { jsonResponse, errorResponse, generateUUID } from "../lib/utils";
import { createInvoice } from "../lib/qvapay";

const orders = new Hono<{ Bindings: Env }>();

/**
 * POST /api/orders
 * Crear orden + factura QvaPay
 * Body: { product_id, buyer_qvapay_uuid }
 */
orders.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.product_id || !body?.buyer_qvapay_uuid) {
    return errorResponse("product_id y buyer_qvapay_uuid son requeridos");
  }

  // Obtener producto + vendedor
  const product = await c.env.DB.prepare(
    `
    SELECT p.*, s.id as seller_id, s.qvapay_uuid as seller_uuid, s.kyc_verified
    FROM products p
    JOIN sellers s ON s.id = p.seller_id
    WHERE p.id = ? AND p.is_active = 1
  `
  )
    .bind(body.product_id)
    .first();

  if (!product) return errorResponse("Producto no encontrado o inactivo", 404);

  // Opcional: bloquear compra si el vendedor no tiene KYC
  // if ((product as any).kyc_verified !== 1) {
  //   return errorResponse("Este vendedor aún no tiene KYC verificado", 403);
  // }

  const amount = Number((product as any).price);
  const platformFee = Math.round(amount * 0.1 * 100) / 100; // 10%
  const sellerAmount = Math.round((amount - platformFee) * 100) / 100;

  // Crear factura en QvaPay
  const invoice = await createInvoice(
    c.env,
    amount,
    `Compra: ${(product as any).title}`,
    `order-${Date.now()}`
  );

  if (!invoice.success) {
    return errorResponse(invoice.error || "Error creando factura", 502);
  }

  // Guardar orden
  const order = await c.env.DB.prepare(
    `
    INSERT INTO orders (
      product_id, buyer_qvapay_uuid, seller_id,
      amount, platform_fee, seller_amount,
      qvapay_invoice_uuid, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
    RETURNING *
  `
  )
    .bind(
      body.product_id,
      body.buyer_qvapay_uuid,
      (product as any).seller_id,
      amount,
      platformFee,
      sellerAmount,
      invoice.invoice_uuid
    )
    .first();

  return jsonResponse(
    {
      ok: true,
      order,
      payment_url: invoice.payment_url,
      invoice_uuid: invoice.invoice_uuid,
    },
    201
  );
});

/**
 * GET /api/orders/:id
 */
orders.get("/:id", async (c) => {
  const id = c.req.param("id");
  const order = await c.env.DB.prepare("SELECT * FROM orders WHERE id = ?")
    .bind(id)
    .first();

  if (!order) return errorResponse("Orden no encontrada", 404);
  return jsonResponse({ ok: true, order });
});

/**
 * GET /api/orders/buyer/:uuid
 * Historial del comprador
 */
orders.get("/buyer/:uuid", async (c) => {
  const uuid = c.req.param("uuid");
  const { results } = await c.env.DB.prepare(
    `
    SELECT o.*, p.title as product_title
    FROM orders o
    JOIN products p ON p.id = o.product_id
    WHERE o.buyer_qvapay_uuid = ?
    ORDER BY o.created_at DESC
    LIMIT 50
  `
  )
    .bind(uuid)
    .all();

  return jsonResponse({ ok: true, orders: results });
});

export default orders;
