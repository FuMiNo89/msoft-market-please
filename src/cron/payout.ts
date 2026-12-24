import type { Env } from "../lib/types";
import { transferToUser } from "../lib/qvapay";

/**
 * Cron diario (08:00 UTC)
 * - Busca órdenes delivered con más de 7 días
 * - Mueve balance_pending → balance_available
 * - Crea payout y llama a /v2/transfer
 * - Solo si el vendedor tiene KYC verificado
 */
export async function handlePayoutCron(env: Env) {
  const db = env.DB;
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  console.log(`[Cron] Iniciando payouts. Fecha límite: ${sevenDaysAgo}`);

  // 1. Buscar órdenes listas para liberar
  const { results: readyOrders } = await db
    .prepare(
      `
      SELECT o.id, o.seller_id, o.seller_amount, s.qvapay_uuid, s.kyc_verified
      FROM orders o
      JOIN sellers s ON s.id = o.seller_id
      WHERE o.status = 'delivered'
        AND o.delivered_at < ?
        AND o.completed_at IS NULL
    `
    )
    .bind(sevenDaysAgo)
    .all();

  if (!readyOrders || readyOrders.length === 0) {
    console.log("[Cron] No hay órdenes listas para liberar");
    return;
  }

  console.log(`[Cron] Órdenes encontradas: ${readyOrders.length}`);

  // 2. Agrupar por vendedor
  const bySeller = new Map<
    number,
    { amount: number; uuid: string; kyc: number; orderIds: number[] }
  >();

  for (const order of readyOrders as any[]) {
    if (!bySeller.has(order.seller_id)) {
      bySeller.set(order.seller_id, {
        amount: 0,
        uuid: order.qvapay_uuid,
        kyc: order.kyc_verified,
        orderIds: [],
      });
    }
    const entry = bySeller.get(order.seller_id)!;
    entry.amount += Number(order.seller_amount);
    entry.orderIds.push(order.id);
  }

  // 3. Procesar cada vendedor
  for (const [sellerId, data] of bySeller) {
    // Solo si tiene KYC
    if (data.kyc !== 1) {
      console.log(`[Cron] Vendedor ${sellerId} sin KYC. Se omite.`);
      continue;
    }

    if (data.amount <= 0) continue;

    try {
      // 3.1 Mover de pending → available
      await db
        .prepare(
          `
          UPDATE sellers 
          SET balance_pending = balance_pending - ?,
              balance_available = balance_available + ?,
              updated_at = datetime('now')
          WHERE id = ?
        `
        )
        .bind(data.amount, data.amount, sellerId)
        .run();

      // 3.2 Crear registro de payout
      const payoutResult = await db
        .prepare(
          `
          INSERT INTO payouts (seller_id, amount, status)
          VALUES (?, ?, 'processing')
          RETURNING id
        `
        )
        .bind(sellerId, data.amount)
        .first();

      const payoutId = (payoutResult as any)?.id;

      // 3.3 Llamar a la API de QvaPay
      const transfer = await transferToUser(env, data.uuid, data.amount);

      if (transfer.success) {
        // Éxito
        await db
          .prepare(
            `
            UPDATE payouts 
            SET status = 'completed', 
                qvapay_transfer_id = ?,
                completed_at = datetime('now')
            WHERE id = ?
          `
          )
          .bind(transfer.transfer_id, payoutId)
          .run();

        // Descontar de available
        await db
          .prepare(
            `
            UPDATE sellers 
            SET balance_available = balance_available - ?,
                updated_at = datetime('now')
            WHERE id = ?
          `
          )
          .bind(data.amount, sellerId)
          .run();

        // Marcar órdenes como completed
        const placeholders = data.orderIds.map(() => "?").join(",");
        await db
          .prepare(
            `
            UPDATE orders 
            SET status = 'completed', 
                completed_at = datetime('now'),
                updated_at = datetime('now')
            WHERE id IN (${placeholders})
          `
          )
          .bind(...data.orderIds)
          .run();

        console.log(`[Cron] Payout exitoso vendedor ${sellerId}: ${data.amount}`);
      } else {
        // Falló la transferencia → dejar el dinero en available para reintento
        await db
          .prepare(
            `
            UPDATE payouts 
            SET status = 'failed', 
                error_message = ?
            WHERE id = ?
          `
          )
          .bind(transfer.error || "Error desconocido", payoutId)
          .run();

        console.error(`[Cron] Payout fallido vendedor ${sellerId}:`, transfer.error);
      }
    } catch (err) {
      console.error(`[Cron] Error procesando vendedor ${sellerId}:`, err);
    }
  }

  console.log("[Cron] Finalizado");
}
