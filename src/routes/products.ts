import { Hono } from "hono";
import type { Env } from "../lib/types";
import { jsonResponse, errorResponse } from "../lib/utils";

const products = new Hono<{ Bindings: Env }>();

/**
 * GET /api/products
 * Listar productos activos (opcionalmente por seller)
 */
products.get("/", async (c) => {
  const sellerId = c.req.query("seller_id");
  let query = `
    SELECT p.*, s.store_name, s.store_slug
    FROM products p
    JOIN sellers s ON s.id = p.seller_id
    WHERE p.is_active = 1
  `;
  const params: any[] = [];

  if (sellerId) {
    query += " AND p.seller_id = ?";
    params.push(sellerId);
  }

  query += " ORDER BY p.created_at DESC LIMIT 100";

  const { results } = await c.env.DB.prepare(query).bind(...params).all();
  return jsonResponse({ ok: true, products: results });
});

/**
 * GET /api/products/:id
 */
products.get("/:id", async (c) => {
  const id = c.req.param("id");
  const product = await c.env.DB.prepare(
    `
    SELECT p.*, s.store_name, s.store_slug, s.kyc_verified
    FROM products p
    JOIN sellers s ON s.id = p.seller_id
    WHERE p.id = ? AND p.is_active = 1
  `
  )
    .bind(id)
    .first();

  if (!product) return errorResponse("Producto no encontrado", 404);
  return jsonResponse({ ok: true, product });
});

/**
 * POST /api/products
 * Crear producto (requiere seller_id y file_key ya subido)
 * Body: { seller_id, title, description, price, file_key, download_limit?, download_expiry_hours? }
 */
products.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.seller_id || !body?.title || !body?.price || !body?.file_key) {
    return errorResponse("seller_id, title, price y file_key son requeridos");
  }

  // Verificar que el vendedor existe
  const seller = await c.env.DB.prepare("SELECT id, kyc_verified FROM sellers WHERE id = ?")
    .bind(body.seller_id)
    .first();

  if (!seller) return errorResponse("Vendedor no encontrado", 404);

  // Opcional: bloquear creación si no tiene KYC
  // if ((seller as any).kyc_verified !== 1) {
  //   return errorResponse("Debes verificar KYC antes de publicar productos", 403);
  // }

  const result = await c.env.DB.prepare(
    `
    INSERT INTO products (
      seller_id, title, description, price, file_key,
      download_limit, download_expiry_hours
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    RETURNING *
  `
  )
    .bind(
      body.seller_id,
      body.title,
      body.description || null,
      body.price,
      body.file_key,
      body.download_limit ?? 3,
      body.download_expiry_hours ?? 24
    )
    .first();

  return jsonResponse({ ok: true, product: result }, 201);
});

/**
 * PATCH /api/products/:id
 * Actualizar producto (solo campos permitidos)
 */
products.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  if (!body) return errorResponse("Body requerido");

  const allowed = ["title", "description", "price", "is_active", "download_limit", "download_expiry_hours"];
  const updates: string[] = [];
  const values: any[] = [];

  for (const key of allowed) {
    if (body[key] !== undefined) {
      updates.push(`${key} = ?`);
      values.push(body[key]);
    }
  }

  if (updates.length === 0) return errorResponse("Nada que actualizar");

  values.push(id);
  await c.env.DB.prepare(
    `UPDATE products SET ${updates.join(", ")}, updated_at = datetime('now') WHERE id = ?`
  )
    .bind(...values)
    .run();

  return jsonResponse({ ok: true });
});

export default products;
