# porcicola-Bot

Monorepo de la **Porcicola**: bot WhatsApp (n8n) + plataforma web de operaciones (4 roles) + enlace entre ambos.

| Pieza | Estado |
|-------|--------|
| Bot WhatsApp (n8n) | **v5** — conversación coherente con el cliente |
| Documentación / proceso / prompts | En `elementos/` |
| Plataforma web | En `plataforma/` — demo en https://porcicolabot.netlify.app |
| Enlace n8n → plataforma | `POST /api/enlace/pedidos` |
| Aviso stock → cliente | `POST` webhook n8n tras verificación del Carnicero |

Repo: [ehpenar/porcicola-Bot](https://github.com/ehpenar/porcicola-Bot)

---

## Flujo de compra (oficial)

Un solo pedido cambia de estado. Cada rol actúa en su turno.  
⏱ El **cronómetro de producción** arranca en la **primera** verificación de Comercial y se detiene con **Listo para despacho**.

### Camino feliz (diagrama)

```mermaid
flowchart TD
  A[Cliente WhatsApp / captura manual] --> B[capturado]
  B -->|Comercial: Pedido verificado| C[verificado_comercial]
  C -->|Carnicero: Hecho OK| D[stock_verificado]
  D -->|Comercial: Pago listo| E[pago_marcado]
  E -->|Contable: Pago verificado| F[liberado_produccion]
  F -->|Comercial: Listo para despacho| G[listo_despacho]
  G --> H[Trabajo terminado]
```

```text
Cliente (WhatsApp) o captura manual
        │
        ▼
   capturado                 ← Comercial «Por verificar»
        │  ① Pedido verificado  (⏱ arranca cronómetro)
        │     → notificación sonido a Carnicero
        ▼
 verificado_comercial        ← Carnicero «Por verificar»
        │  ② Disponible / Hay menos / No hay → Hecho
        │     → notificación a Comercial (stock OK o faltantes)
        ▼
  stock_verificado           ← Comercial «Por cobrar»
        │  ③ Pago listo (solo Comercial)
        │     → notificación sonido a Contable
        ▼
  pago_marcado               ← Contable «Por verificar pago»
        │  ④ Pago verificado
        │     → notificación sonido a Comercial
        ▼
 liberado_produccion         ← Comercial «Listo para cerrar»
        │  ⑤ Marcar listo para despacho
        │     → notificación sonido a TODOS  (⏱ para)
        ▼
  listo_despacho             ← TERMINADO
```

### Paso a paso: rol y botones

| # | Estado | Quién | Botones / acciones | Siguiente estado |
|---|--------|-------|--------------------|------------------|
| 0 | — | Bot o **Comercial** | Crear pedido (WhatsApp / manual / demo) | `capturado` |
| 1 | `capturado` | **Comercial** | **Pedido verificado** | `verificado_comercial` |
| 1b | `capturado` | **Comercial** | **Enviar a corrección** (nota: qué corregir) → parking interno «Por ajustar» | `en_correccion` |
| 1c | `capturado` | **Comercial** | **Rechazar** (motivo) → histórico; no se deshace | `rechazado` |
| 2 | `verificado_comercial` | **Carnicero** | Por línea: **Disponible** (+ peso), **Hay menos**, **No hay** → **Hecho** | `stock_verificado` (todo OK) o `en_correccion` (faltantes) |
| 3 | `stock_verificado` | **Comercial** | **Pago listo** | `pago_marcado` |
| 3b | `stock_verificado` | **Comercial** | **Devolver a ajuste** | `en_correccion` |
| 4 | `pago_marcado` | **Contable** | **Pago verificado** | `liberado_produccion` |
| 5 | `liberado_produccion` | **Comercial** | **Marcar listo para despacho** | `listo_despacho` (**fin**) |

### Desvío: faltantes de stock

```text
Carnicero → Hecho (Hay menos / No hay)
        ▼
  en_correccion              ← Comercial «Por ajustar»
        │  edita pedido (cliente, productos, cantidades)
        │  → Reenviar a carnicero   → verificado_comercial
        │  → Regresar a captura     → capturado
        ▼
  (vuelve stock → cobro → listo)
```

**«Enviar a corrección»** desde `capturado` es un parking **interno de Comercial**: saca el pedido de «Por verificar» sin rechazarlo ni mandarlo al Carnicero, para arreglarlo y seguir.

### Quién hace qué (resumen)

| Rol | En el camino feliz | Al terminar su parte |
|-----|--------------------|----------------------|
| **Comercial** | Verifica → **Pago listo** → (espera Contable) → **Listo para despacho** | Cierra el trabajo |
| **Carnicero** | Stock + peso → **Hecho** | Termina al confirmar stock |
| **Contable** | **Pago verificado** tras el cobro de Comercial | No cierra el pedido |
| **General** | Puede actuar como cualquier rol + estadísticas | — |

### Notificaciones con sonido

| Evento | Quién recibe |
|--------|----------------|
| Pedido pasa a **Verificado** | Carnicero |
| Carnicero **Hecho** (stock OK) | Comercial |
| Carnicero **Hecho** (faltantes → corrección) | Comercial (mensaje de faltantes) |
| Comercial **Pago listo** | Contable |
| Contable **Pago verificado** | Comercial |
| Comercial **Listo para despacho** | Todos los roles |

### Detalle stock (Carnicero)

1. Pedido en **Carnicero → Por verificar** tras la verificación comercial.
2. Panel de disponibilidad: por cada producto elige **Disponible** / **Hay menos** / **No hay** e ingresa peso si aplica.
3. Pulsa **Hecho**:
   - todo OK → `stock_verificado` (Comercial cobra); **acaba el trabajo del Carnicero**  
   - faltantes → `en_correccion` (Comercial ajusta con el cliente)

Webhook n8n de stock (si está configurado): `STOCK_WEBHOOK_URL`.  
Detalle del enlace: [`elementos/ENLACE_N8N_PLATAFORMA.md`](elementos/ENLACE_N8N_PLATAFORMA.md).

---

## Estadísticas (panel General)

Las métricas viven en **General → Panel** y **General → Estadísticas** (no en la cola Comercial).  
Puedes filtrar gráficas y rankings por **7 días / 14 días / 4 semanas / 3 meses**.

### Qué significa cada indicador

| Indicador | Significado |
|-----------|-------------|
| **Capturados hoy** | Pedidos creados hoy (bot o manual). |
| **Por verificar** | Pedidos en `capturado` esperando a Comercial. |
| **Esperando pago** | Pedidos en stock / cobro pendiente (`stock_verificado`, rutas legacy de pago, etc.). |
| **En producción** | Pago marcado o verificado (`pago_marcado` / `liberado_produccion`) y aún no **Listo para despacho**. |
| **Archivados hoy** | Pedidos archivados en el día (si aplica). |
| **Tiempo hasta verificar** *(antes “SLA verificación”)* | Promedio de tiempo entre **crear el pedido** y que Comercial pulse **Pedido verificado**. Mide qué tan rápido Comercial atiende la cola. |
| **Tiempo de pago (legacy)** *(antes “SLA pago”)* | Promedio entre **solicitar pago** y **recibir comprobante** (ruta antigua WhatsApp/QR). Con el flujo actual de **Pago listo** suele quedar vacío. |
| **Tiempo de producción** *(antes “SLA producción”)* | Promedio del **cronómetro**: desde la **1ª verificación comercial** hasta **Listo para despacho**. |
| **% comprobantes rechazados** | De los comprobantes ya resueltos, qué % fueron rechazados. |
| **Cliente que más pagó** | Quien suma más `monto_pagado` en el periodo. |
| **Cliente con más compras** | Quien tiene más pedidos en el periodo. |
| **Pedido más rápido** | Pedido terminado con menor duración de producción (verificación → listo). |
| **Pedidos por periodo** | Volumen de pedidos creados (días, semanas o meses). |
| **Distribución por estado** | Cuántos pedidos hay en cada estado dentro del periodo. |

### SLA en palabras simples

- **Verificación** = “¿Cuánto tarda Comercial en revisar un pedido nuevo?”  
- **Producción** = “¿Cuánto dura el pedido desde que Comercial lo aprueba hasta que lo da por listo?”  

---

## Estructura del repositorio

```text
porcicola-Bot/
├── workflows/          # Workflows n8n (v3 archive → v5 actual)
├── elementos/          # Proceso, análisis, diagramas, prompts Lovable
├── plataforma/         # App web Porcicola Ops
└── netlify.toml        # Deploy Netlify (base: plataforma)
```

### Roles en la plataforma

| Rol | Ruta | Función en el flujo |
|-----|------|---------------------|
| General | `/general` | KPIs, todos los pedidos, usuarios, config pago |
| Comercial | `/comercial` | Verificar, ajustar, **Pago listo**, **Listo para despacho** |
| Carnicero | `/carnicero` | Stock + peso → **Hecho** (ahí termina su parte) |
| Contable | `/contable` | **Pago verificado** tras el cobro de Comercial |

### Modo demo

- `VITE_DEMO_MODE=true` (por defecto).
- Login por rol, sin Supabase Auth.
- Pedidos del bot se sincronizan a la UI cada ~5s.

```sh
cd plataforma
cp .env.example .env
bun install
bun run dev   # http://localhost:8080
```

Flujo de prueba sugerido:

1. Comercial → Crear pedido demo → **Pedido verificado** (suena Carnicero)
2. Carnicero → Disponible / peso → **Hecho** (suena Comercial)
3. Comercial → **Pago listo** (suena Contable)
4. Contable → **Pago verificado** (suena Comercial)
5. Comercial → **Marcar listo para despacho** (suena a todos)

### Enlace n8n → plataforma

**Producción:** https://porcicolabot.netlify.app  

```text
POST https://porcicolabot.netlify.app/api/enlace/pedidos
Headers:
  Content-Type: application/json
  X-Enlace-Secret: porcicola-enlace-demo
Body: ={{ $json }}
```

Crea el pedido en **`capturado`**. Guía: [`elementos/ENLACE_N8N_PLATAFORMA.md`](elementos/ENLACE_N8N_PLATAFORMA.md).

### Netlify (env)

| Variable | ¿Secret? | Uso |
|----------|----------|-----|
| `VITE_DEMO_MODE=true` | No | Demo UI |
| `ENLACE_API_KEY` | Sí | Auth del POST de pedidos |
| `STOCK_WEBHOOK_URL` | No | Aviso al cliente tras stock |

Build: base `plataforma`, `bun run build`, publish `dist` (`netlify.toml`).

---

## Cambios recientes (stock + flujo)

1. Nuevo estado **`stock_verificado`** entre Comercial y Contable.
2. Cola **Carnicero → Verificar stock** con panel por producto (disponible / menos / no hay).
3. Contable solo ve pedidos **después** de la confirmación de stock.
4. `POST /api/enlace/aviso-stock` → webhook n8n con mensaje para WhatsApp.
5. README y docs actualizados con el flujo de compra y verificaciones.

---

## Bot WhatsApp — v5

| Aspecto | v3 | v4 | **v5** |
|---------|----|----|--------|
| Vendedor + catálogo PLU | Sí | Sí | **Sí** |
| Memoria | Sí | Ventana 10 | **Ventana 3** |
| Filtro entrada | No | incoming + text | **IF: existe texto** |
| Evitar JSON al cliente | No | Code | **IF1: `confirmado`** |
| Loop con "hola" | **Sí** | Mitigado | Mitigado |

```text
Webhook Green-API
  → IF texto?
       └─ Sí → AI Agent → IF1 confirmado?
              ├─ Sí → POST /api/enlace/pedidos  (no manda JSON al chat)
              └─ No → sendMessage al cliente
```

---

## Seguridad

- Tokens Green-API / `.env` reales **no** van en el repo.
- No marques variables `VITE_*` como secret en Netlify (rompe el build).
- `ENLACE_API_KEY` sí puede ir como secret.

---

## Historial (orientativo)

1. v3 — bot  
2. v4 — anti-loop  
3. v5 — prompt + IF texto/JSON  
4. elementos + plataforma demo  
5. enlace n8n → pedidos  
6. Netlify + Blobs  
7. **Verificación de stock (Carnicero) antes de Contable + webhook al cliente**  
