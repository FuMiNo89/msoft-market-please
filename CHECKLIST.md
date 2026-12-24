# MSOFT Market Please – Checklist de publicación

## 1. Cloudflare

- [ ] Crear proyecto Workers
- [ ] Crear base de datos D1 (`msoft-market`)
- [ ] Ejecutar migración: `wrangler d1 migrations apply msoft-market --remote`
- [ ] Crear bucket R2 (`msoft-market-files`)
- [ ] Configurar bindings en `wrangler.toml` (database_id + bucket)
- [ ] Deploy: `wrangler deploy`

## 2. Secrets

```bash
wrangler secret put QVAPAY_APP_ID
wrangler secret put QVAPAY_APP_SECRET
wrangler secret put QVAPAY_WEBHOOK_SECRET
```

## 3. QvaPay App

- [ ] Cuenta QvaPay con KYC aprobado
- [ ] App creada en el panel de desarrollador
- [ ] Copiar `app-id` y `app-secret`
- [ ] Activar **allowed_transfer** (imprescindible para payouts)
- [ ] Configurar Callback / Webhook URL: `https://TU-DOMINIO.workers.dev/api/webhook/qvapay`
- [ ] Guardar el Webhook Secret

## 4. Dominio y assets

- [ ] Dominio HTTPS (Workers subdominio gratis o custom)
- [ ] Icono 256px+
- [ ] Descripción corta de la MiniApp

## 5. Prueba completa

- [ ] Login / verify initData
- [ ] Crear tienda (seller)
- [ ] Subir archivo → obtener `file_key`
- [ ] Crear producto
- [ ] Crear orden → factura
- [ ] Pagar en simulador / teléfono real
- [ ] Webhook marca orden como `paid` + genera token
- [ ] Descargar con token
- [ ] Verificar que se suma a `balance_pending`
- [ ] Esperar 7 días o forzar fecha en BD de prueba
- [ ] Cron mueve a `balance_available` y hace transfer
- [ ] Verificar payout en QvaPay

## 6. Legal

- [ ] Términos de uso
- [ ] Política de privacidad
- [ ] Solo productos digitales legales

## 7. Enviar a revisión

- [ ] Todo lo anterior completado
- [ ] Enviar MiniApp a revisión de QvaPay
