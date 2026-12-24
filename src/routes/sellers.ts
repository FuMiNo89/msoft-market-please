import { Hono } from "hono";
import type { Env } from "../lib/types";
import { jsonResponse, errorResponse, slugify } from "../lib/utils";

const sellers = new Hono<{ Bindings: Env }>();

/**
 * POST /api/sellers
 * Crear tienda (requiere KYC más adelante)
 * Body: { qvapay_uuid, qvapay_username, store_name }
 */
sellers.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.qvapay_uuid || !body?.qvapay_username || !body?.store_name) {
    return errorResponse("qvapay_uuid, qvapay_username y store_name son requeridos");
  }

  const slug = slugify(body.store_name);
  if (!slug) return errorResponse("Nombre de tienda inválido");

  // Verificar si ya existe
  const existing = await c.env.DB.prepare(
    "SELECT id FROM sellers WHERE qvapay_uuid = ? OR store_slug = ?"
  )
    .bind(body.qvapay_uuid, slug)
    .first();

  if (existing) {
    return errorResponse("Ya existe una tienda con este usuario o nombre", 409);
  }

  const result = await c.env.DB.prepare(
    `
    INSERT INTO sellers (qvapay_username, qvapay_uuid, store_name, store_slug, kyc_verified)
    VALUES (?, ?, ?, ?, 0)
    RETURNING *
  `
  )
    .bind(body.qvapay_username, body.qvapay_uuid, body.store_name, slug)
    .first();

  return jsonResponse({ ok: true, seller: result }, 201);
});

/**
 * GET /api/sellers/:slug
 * Obtener info pública de una tienda
 */
sellers.get("/:slug", async (c) => {
  const slug = c.req.param("slug");
  const seller = await c.env.DB.prepare(
    `
    SELECT id, store_name, store_slug, kyc_verified, created_at
    FROM sellers WHERE store_slug = ?
  `
  )
    .bind(slug)
    .first();

  if (!seller) return errorResponse("Tienda no encontrada", 404);
  return jsonResponse({ ok: true, seller });
});

/**
 * GET /api/sellers/me/:uuid
 * Panel del vendedor (balances, etc.)
 */
sellers.get("/me/:uuid", async (c) => {
  const uuid = c.req.param("uuid");
  const seller = await c.env.DB.prepare(
    `
    SELECT id, store_name, store_slug, kyc_verified,
           balance_pending, balance_available, created_at
    FROM sellers WHERE qvapay_uuid = ?
  `
  )
    .bind(uuid)
    .first();

  if (!seller) return errorResponse("Vendedor no encontrado", 404);
  return jsonResponse({ ok: true, seller });
});

/**
 * PATCH /api/sellers/:id/kyc
 * Marcar KYC como verificado (solo admin / sistema)
 * Body: { verified: true }
 */
sellers.patch("/:id/kyc", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => null);

  if (body?.verified !== true) {
    return errorResponse("Solo se permite marcar como verificado");
  }

  await c.env.DB.prepare(
    `
    UPDATE sellers 
    SET kyc_verified = 1, updated_at = datetime('now')
    WHERE id = ?
  `
  )
    .bind(id)
    .run();

  return jsonResponse({ ok: true, message: "KYC verificado" });
});

export default sellers;
