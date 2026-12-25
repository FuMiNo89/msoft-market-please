import { Hono } from "hono";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import type { Env } from "../lib/types";
import { jsonResponse, errorResponse } from "../lib/utils";
import { getFilebaseClient } from "../lib/filebase";

const download = new Hono<{ Bindings: Env }>();

/**
 * GET /api/download/:token
 * Valida token, límite y expiración → descarga desde Filebase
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

  // Obtener archivo desde Filebase
  const client = getFilebaseClient(c.env);
  const command = new GetObjectCommand({
    Bucket: c.env.FILEBASE_BUCKET,
    Key: o.file_key,
  });

  try {
    const response = await client.send(command);

    if (!response.Body) {
      return errorResponse("Archivo no encontrado en almacenamiento", 404);
    }

    const headers = new Headers();
    headers.set(
      "Content-Disposition",
      `attachment; filename="${o.title || "download"}.pdf"`
    );
    headers.set("Cache-Control", "no-store");
    if (response.ContentType) {
      headers.set("Content-Type", response.ContentType);
    }

    return new Response(response.Body as any, { headers });
  } catch (err: any) {
    console.error("Error descargando desde Filebase:", err);
    return errorResponse("Error al obtener el archivo", 500);
  }
});

/** Marca la orden como delivered y suma al balance_pending del vendedor */
async function markAsDelivered(db: D1Database, order: any) {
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

export default download;
