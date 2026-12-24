import { Hono } from "hono";
import type { Env } from "../lib/types";
import { verifyInitData, jsonResponse, errorResponse } from "../lib/utils";

const auth = new Hono<{ Bindings: Env }>();

/**
 * POST /api/auth/verify
 * Body: { initData: string }
 * Verifica el initData de QvaPay y devuelve el usuario
 */
auth.post("/verify", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.initData) {
    return errorResponse("initData requerido", 400);
  }

  // Usamos el APP_SECRET como bot token (según docs de QvaPay)
  const user = await verifyInitData(body.initData, c.env.QVAPAY_APP_SECRET);
  if (!user) {
    return errorResponse("initData inválido", 401);
  }

  return jsonResponse({
    ok: true,
    user: {
      uuid: user.uuid || user.id,
      username: user.username,
      name: user.name || user.first_name,
    },
  });
});

export default auth;
