import { Hono } from "hono";
import type { Env } from "../lib/types";
import { jsonResponse, errorResponse, generateUUID } from "../lib/utils";
import { uploadFile } from "../lib/filebase";

const upload = new Hono<{ Bindings: Env }>();

/**
 * POST /api/upload
 * Subir archivo a Filebase (máx 50MB)
 * Content-Type: multipart/form-data
 * Campo: file
 */
upload.post("/", async (c) => {
  const formData = await c.req.formData().catch(() => null);
  if (!formData) return errorResponse("FormData requerido");

  const file = formData.get("file") as File | null;
  if (!file) return errorResponse("Campo 'file' requerido");

  // Validar tamaño (50MB)
  const maxSize = 50 * 1024 * 1024;
  if (file.size > maxSize) {
    return errorResponse("Archivo demasiado grande (máx 50MB)", 413);
  }

  // Validar tipo
  const allowed = [
    "application/pdf",
    "application/zip",
    "application/epub+zip",
    "application/x-zip-compressed",
  ];
  if (!allowed.includes(file.type) && !file.name.match(/\.(pdf|zip|epub)$/i)) {
    return errorResponse("Solo se permiten PDF, ZIP o EPUB");
  }

   const key = `msoft-market/products/${generateUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`; 

  try {
    const arrayBuffer = await file.arrayBuffer();
    await uploadFile(
      c.env,
      key,
      arrayBuffer,
      file.type || "application/octet-stream"
    );

    return jsonResponse({
      ok: true,
      file_key: key,
      size: file.size,
      name: file.name,
    });
  } catch (err: any) {
    console.error("Error subiendo a Filebase:", err);
    return errorResponse("Error al subir el archivo", 500);
  }
});

export default upload;
