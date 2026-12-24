import { Hono } from "hono";
import type { Env } from "../lib/types";
import { jsonResponse, errorResponse } from "../lib/utils";

const download = new Hono<{ Bindings: Env }>();

/**
 * GET /api/download/:token
 * Valida token, límite y expiración → genera URL firmada de R2 (5 min)
 */
download.get("/:token", async (c) => {
  const token = c.req.param("token");

  const order = await c.env.DB.prepare(
    `
    SELECT o.*, p.file_key, p.title
    FROM orders o
    JOIN products p ON p.id = o.product_id
    WHERE o.download_token = ?
  `
  )
    .bind(token)
    .first();

  if (!order) return errorResponse("Token inválido", 404);

  const o = order as any;

  // Verificar estado
  if (o.status !== "paid" && o.status !== "delivered") {
    return errorResponse("Orden no pagada o ya completada", 403);
  }

  // Verificar expiración
  if (o.download_expires_at && new Date(o.download_expires_at) < new Date()) {
    // Marcar como delivered si aún no lo está
    if (o.status === "paid") {
      await markAsDelivered(c.env.DB, o);
    }
    return errorResponse("El enlace de descarga ha expirado", 410);
  }

  // Verificar límite de descargas
  if (o.download_count >= o.download_limit) {
    if (o.status === "paid") {
      await markAsDelivered(c.env.DB, o);
    }
    return errorResponse("Se alcanzó el límite de descargas", 403);
  }

  // Generar URL firmada de R2 (expira en 5 minutos)
  const signedUrl = await c.env.R2.createMultipartUpload
    ? // Fallback simple: usar presigned si está disponible
      await getSignedUrl(c.env.R2, o.file_key)
    : null;

  // Como R2 en Workers no tiene createPresignedUrl nativo en todos los runtimes,
  // usamos un enfoque alternativo: stream directo o generar con AWS SDK si se añade.
  // Por simplicidad y fiabilidad, redirigimos a un endpoint interno de descarga stream.

  // Incrementar contador
  await c.env.DB.prepare(
    `
    UPDATE orders 
    SET download_count = download_count + 1,
        updated_at = datetime('now')
    WHERE id = ?
  `
  )
    .bind(o.id)
    .run();

  // Si llegó al límite, marcar como delivered
  if (o.download_count + 1 >= o.download_limit) {
    await markAsDelivered(c.env.DB, o);
  }

  // Stream del archivo desde R2
  const object = await c.env.R2.get(o.file_key);
  if (!object) return errorResponse("Archivo no encontrado en almacenamiento", 404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Content-Disposition", `attachment; filename="${o.title || "download"}.pdf"`);
  headers.set("Cache-Control", "no-store");

  return new Response(object.body, { headers });
});

/** Marca la orden como delivered y suma al balance_pending del vendedor */
async function markAsDelivered(db: D1Database, order: any) {
  // Solo si aún está en paid
  const result = await db
    .prepare(
      `
      UPDATE orders 
      SET status = 'delivered', 
          delivered_at = datetime('now'),
          updated_at = datetime('now')
      WHERE id = ? AND status = 'paid'
    `
    )
    .bind(order.id)
    .run();

  if (result.meta.changes > 0) {
    await db
      .prepare(
        `
        UPDATE sellers 
        SET balance_pending = balance_pending + ?,
            updated_at = datetime('now')
        WHERE id = ?
      `
      )
      .bind(order.seller_amount, order.seller_id)
      .run();
  }
}

/** Placeholder para URL firmada (R2 no tiene presign nativo simple en Workers) */
async function getSignedUrl(r2: R2Bucket, key: string): Promise<string | null> {
  // En producción se recomienda usar un endpoint de proxy o AWS SDK.
  // Por ahora devolvemos null y usamos stream directo.
  return null;
}

export default download;
