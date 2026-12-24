import type { Env } from "./types";

const QVAPAY_BASE = "https://api.qvapay.com";

interface TransferResult {
  success: boolean;
  transfer_id?: string;
  error?: string;
}

/** Crear factura en QvaPay */
export async function createInvoice(
  env: Env,
  amount: number,
  description: string,
  externalId: string
): Promise<{ success: boolean; invoice_uuid?: string; payment_url?: string; error?: string }> {
  try {
    const res = await fetch(`${QVAPAY_BASE}/v2/create_invoice`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${env.QVAPAY_APP_ID}:${env.QVAPAY_APP_SECRET}`,
      },
      body: JSON.stringify({
        amount,
        description,
        external_id: externalId,
        // callback_url se configura en el panel de la App
      }),
    });

    const data = await res.json() as any;

    if (!res.ok) {
      return { success: false, error: data.message || data.error || "Error creando factura" };
    }

    return {
      success: true,
      invoice_uuid: data.uuid || data.invoice_uuid,
      payment_url: data.payment_url || data.url,
    };
  } catch (err: any) {
    return { success: false, error: err.message || "Error de red" };
  }
}

/** Transferir fondos a un usuario de QvaPay */
export async function transferToUser(
  env: Env,
  toUuid: string,
  amount: number
): Promise<TransferResult> {
  try {
    const res = await fetch(`${QVAPAY_BASE}/v2/transfer`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${env.QVAPAY_APP_ID}:${env.QVAPAY_APP_SECRET}`,
      },
      body: JSON.stringify({
        to: toUuid,
        amount,
        description: "MSOFT Market payout",
      }),
    });

    const data = await res.json() as any;

    if (!res.ok) {
      return { success: false, error: data.message || data.error || "Error en transferencia" };
    }

    return {
      success: true,
      transfer_id: data.uuid || data.transfer_id || data.id,
    };
  } catch (err: any) {
    return { success: false, error: err.message || "Error de red" };
  }
}
