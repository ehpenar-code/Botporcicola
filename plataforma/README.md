# Porcicola Ops (plataforma)

App web interna de la carnicería. Parte del monorepo [porcicola-Bot](https://github.com/ehpenar/porcicola-Bot).

## Supabase (proyecto `porcicola Bot`)

Ref: `xfgjlhrsacjqhalfcuam` · URL: `https://xfgjlhrsacjqhalfcuam.supabase.co`

1. Aplica el schema (SQL Editor o script):
   - Archivo: `supabase/migrations/20261202120000_porcicola_ops.sql`
   - O: `SUPABASE_ACCESS_TOKEN=sbp_… node scripts/apply-supabase-schema.mjs`
   - O: `DATABASE_URL='postgresql://…' node scripts/apply-supabase-schema.mjs`
2. Crea/actualiza usuarios: `SEED_PASSWORD=123456 node scripts/seed-supabase-users.mjs`
   - Credenciales locales (no git): `CREDENCIALES.local.md`
   - Para `1234`: en Supabase Auth baja el mínimo a 4 y re-seedea con `SEED_PASSWORD=1234`
3. En `.env` / Netlify: `VITE_DEMO_MODE=false` + URL/keys (ver `.env.example`).
4. Login: elige rol → escribe correo y contraseña. Cambio de clave en **Mi cuenta**.
5. Contable → **Facturas** (export JSON/CSV/Excel). Admin → **Estadísticas** ampliadas.

## Modo demo (opcional)

Sin Auth: en login elige el rol. Datos en `localStorage` (+ pedidos del bot).

```sh
cp .env.example .env
bun install   # o npm i / bun i
bun run dev   # http://localhost:8080
```

`VITE_DEMO_MODE=true` solo si quieres demo local sin Supabase.

## Flujo de compra (resumen)

```text
capturado
  → Comercial: Pedido verificado          (⏱ + aviso Carnicero)
  → Carnicero: Disponible/… + Hecho       (aviso Comercial)
  → Comercial: Pago listo → pago_marcado  (aviso Contable)
  → Contable: Pago verificado → liberado_produccion (aviso Comercial)
  → Comercial: Listo para despacho        (⏱ para; aviso a todos)
```

| Paso | Rol | Botón principal |
|------|-----|-----------------|
| Datos | Comercial | Pedido verificado |
| Stock | Carnicero | Hecho |
| Cobro | Comercial | Pago listo |
| Verificar pago | Contable | Pago verificado |
| Fin | Comercial | Listo para despacho |

Detalle completo (diagrama + desvíos): [README del monorepo](../README.md#flujo-de-compra-oficial).

Significado de KPIs / SLA y rankings: [Estadísticas](../README.md#estadísticas-panel-general).

## Deploy Netlify

Sitio: **https://porcicolabot.netlify.app**

Build (ya en `netlify.toml` del monorepo):

| Setting | Valor |
|---------|--------|
| Base directory | `plataforma` |
| Build command | `bun run build` |
| Publish directory | `dist` |

Variables de entorno en Netlify (Project configuration → Environment variables):

| Key | Value | ¿Secret? |
|-----|--------|----------|
| `VITE_DEMO_MODE` | `false` | **No** |
| `ENLACE_API_KEY` | `porcicola-enlace-demo` | **No** en demo (si es secret, Netlify falla el build) |
| `STOCK_WEBHOOK_URL` | URL webhook n8n | **No** |
| `VITE_SUPABASE_URL` | `https://xfgjlhrsacjqhalfcuam.supabase.co` | **No** |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable key | **No** |
| `SUPABASE_URL` | misma URL | **No** |
| `SUPABASE_PUBLISHABLE_KEY` | publishable key | **No** |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key | **Sí** |

Si ya las marcaste secret: quita el check “secret” o deja `SECRETS_SCAN_OMIT_KEYS` (ya está en `netlify.toml`). Borra `VITE_ENLACE_API_KEY` si existe.

Tras el deploy, el enlace del bot es:

`https://porcicolabot.netlify.app/api/enlace/pedidos`

## Enlace n8n → plataforma

El bot WhatsApp (n8n), cuando el pedido queda **`confirmado`**, hace `POST` a este endpoint y la app crea el pedido en estado **`capturado`** (cola Comercial → Por verificar).

```
POST https://porcicolabot.netlify.app/api/enlace/pedidos
Header: Content-Type: application/json
Header: X-Enlace-Secret: porcicola-enlace-demo
Body: ={{ $json }}   # item crudo del AI Agent (output string + wid)
```

| Qué acepta | Ejemplo |
|------------|---------|
| Item crudo n8n | `{ "output": "{...comanda...}", "body": { "instanceData": { "wid": "57…@c.us" } } }` |
| Comanda parseada | `{ "estado": "confirmado", "cliente": {...}, "productos": [...] }` |
| Array de items | Usa el primero |

En demo:

- Los pedidos viven en `.data/enlace-pedidos.json` (gitignored).
- La UI los importa a `localStorage` y refresca cada ~5s.
- Secreto por defecto: `porcicola-enlace-demo` (`ENLACE_API_KEY` / `VITE_ENLACE_API_KEY`).

Guía completa (nodo HTTP Request, curl, mapeo de campos):  
[`elementos/ENLACE_N8N_PLATAFORMA.md`](../elementos/ENLACE_N8N_PLATAFORMA.md)

## Roles

| Rol | Ruta | En el flujo |
|-----|------|-------------|
| General | `/general` | Admin / KPIs |
| Comercial | `/comercial` | Verifica datos del pedido |
| Carnicero | `/carnicero` | Verifica stock → luego produce |
| Contable | `/contable` | Cobra solo tras stock OK |

Stack: React 19 · TanStack Start/Router/Query · Tailwind · shadcn/ui · Supabase.
