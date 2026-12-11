import { formatCOP, productionDurationMs, type Pedido, type PedidoStatus } from "./pedidos";

function sameLocalDay(iso: string | null, ref: Date) {
  if (!iso) return false;
  const d = new Date(iso);
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth() && d.getDate() === ref.getDate();
}

function avg(values: number[]) {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function diff(a: string | null, b: string | null) {
  if (!a || !b) return null;
  return new Date(b).getTime() - new Date(a).getTime();
}

export type StatsPeriod = "7d" | "14d" | "4w" | "3m";

export const STATS_PERIOD_LABEL: Record<StatsPeriod, string> = {
  "7d": "7 días",
  "14d": "14 días",
  "4w": "4 semanas",
  "3m": "3 meses",
};

export function periodDaySpan(period: StatsPeriod): number {
  if (period === "7d") return 7;
  if (period === "14d") return 14;
  if (period === "4w") return 28;
  return 90;
}

/** Pedidos creados dentro del periodo (días calendario hacia atrás, incluido hoy). */
export function filterPedidosByPeriod(pedidos: Pedido[], period: StatsPeriod, now: Date = new Date()) {
  const days = periodDaySpan(period);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return pedidos.filter((p) => new Date(p.created_at) >= start);
}

export type Kpis = {
  capturadosHoy: number;
  porVerificar: number;
  esperandoPago: number;
  enProduccion: number;
  archivadosHoy: number;
  /** Promedio created_at → verified_at */
  slaVerificacionMs: number | null;
  /** Promedio payment_requested_at → proof_received_at (ruta legacy) */
  slaPagoMs: number | null;
  /** Promedio verified_at → prep_done_at (cronómetro de producción) */
  slaProduccionMs: number | null;
  pctComprobantesRechazados: number | null;
};

export function computeKpis(
  pedidos: Pedido[],
  comprobantes: { resultado: "pendiente" | "aceptado" | "rechazado" }[],
  now: Date = new Date(),
): Kpis {
  const count = (statuses: PedidoStatus[]) => pedidos.filter((p) => statuses.includes(p.status)).length;
  const resolved = comprobantes.filter((c) => c.resultado !== "pendiente");
  const rejected = resolved.filter((c) => c.resultado === "rechazado").length;
  return {
    capturadosHoy: pedidos.filter((p) => sameLocalDay(p.created_at, now)).length,
    porVerificar: count(["capturado"]),
    esperandoPago: count([
      "stock_verificado",
      "pago_marcado",
      "verificado_comercial",
      "pago_solicitado",
      "comprobante_recibido",
    ]),
    enProduccion: count(["liberado_produccion"]),
    archivadosHoy: pedidos.filter((p) => p.status === "archivado" && sameLocalDay(p.archived_at, now)).length,
    slaVerificacionMs: avg(pedidos.map((p) => diff(p.created_at, p.verified_at)).filter((x): x is number => x != null)),
    slaPagoMs: avg(
      pedidos.map((p) => diff(p.payment_requested_at, p.proof_received_at)).filter((x): x is number => x != null && x >= 0),
    ),
    slaProduccionMs: avg(pedidos.map((p) => productionDurationMs(p)).filter((x): x is number => x != null)),
    pctComprobantesRechazados: resolved.length ? (rejected / resolved.length) * 100 : null,
  };
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function weekKey(d: Date) {
  const tmp = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (tmp.getDay() + 6) % 7; // lunes = 0
  tmp.setDate(tmp.getDate() - day);
  return dayKey(tmp);
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const dayLabel = new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "short" });
const monthLabel = new Intl.DateTimeFormat("es-CO", { month: "short", year: "2-digit" });

export type SeriePunto = { key: string; label: string; pedidos: number; produccionMin: number | null };

export function pedidosPorDia(pedidos: Pedido[], days = 14, now: Date = new Date()): SeriePunto[] {
  const rows: SeriePunto[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    rows.push({ key: dayKey(d), label: dayLabel.format(d), pedidos: 0, produccionMin: null });
  }
  return fillSerie(rows, pedidos, (iso) => dayKey(new Date(iso)));
}

export function pedidosPorSemana(pedidos: Pedido[], weeks = 4, now: Date = new Date()): SeriePunto[] {
  const rows: SeriePunto[] = [];
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - i * 7);
    rows.push({ key: weekKey(d), label: `Sem ${dayLabel.format(d)}`, pedidos: 0, produccionMin: null });
  }
  return fillSerie(rows, pedidos, (iso) => weekKey(new Date(iso)));
}

export function pedidosPorMes(pedidos: Pedido[], months = 3, now: Date = new Date()): SeriePunto[] {
  const rows: SeriePunto[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    rows.push({ key: monthKey(d), label: monthLabel.format(d), pedidos: 0, produccionMin: null });
  }
  return fillSerie(rows, pedidos, (iso) => monthKey(new Date(iso)));
}

function fillSerie(rows: SeriePunto[], pedidos: Pedido[], keyOf: (iso: string) => string) {
  const index = new Map(rows.map((r, i) => [r.key, i]));
  const prodByBucket = new Map<string, number[]>();
  for (const p of pedidos) {
    const i = index.get(keyOf(p.created_at));
    if (i != null) rows[i]!.pedidos += 1;
    const dur = productionDurationMs(p);
    if (dur != null && p.prep_done_at) {
      const k = keyOf(p.prep_done_at);
      if (index.has(k)) prodByBucket.set(k, [...(prodByBucket.get(k) ?? []), dur]);
    }
  }
  for (const r of rows) {
    const list = prodByBucket.get(r.key);
    if (list?.length) r.produccionMin = Math.round(list.reduce((a, b) => a + b, 0) / list.length / 60000);
  }
  return rows;
}

export function seriePorPeriodo(pedidos: Pedido[], period: StatsPeriod, now: Date = new Date()): SeriePunto[] {
  if (period === "7d") return pedidosPorDia(pedidos, 7, now);
  if (period === "14d") return pedidosPorDia(pedidos, 14, now);
  if (period === "4w") return pedidosPorSemana(pedidos, 4, now);
  return pedidosPorMes(pedidos, 3, now);
}

export function distribucionPorStatus(pedidos: Pedido[]) {
  const map = new Map<PedidoStatus, number>();
  for (const p of pedidos) map.set(p.status, (map.get(p.status) ?? 0) + 1);
  return [...map.entries()].map(([status, total]) => ({ status, total })).sort((a, b) => b.total - a.total);
}

function clienteKey(p: Pedido) {
  const raw = (p.cliente_cedula || p.cliente_telefono || p.cliente_nombre || p.id).trim().toLowerCase();
  return raw || p.id;
}

export type ClienteRanking = {
  key: string;
  nombre: string;
  compras: number;
  totalPagado: number;
};

export type ClienteActividad = ClienteRanking & {
  ultimaCompraAt: string | null;
  msDesdeUltima: number | null;
};

export type RankingOperativo = {
  clienteMasPagado: ClienteRanking | null;
  clienteMenosPagado: ClienteRanking | null;
  clienteMasCompras: ClienteRanking | null;
  clienteMenosCompras: ClienteRanking | null;
  pedidoMasRapido: { codigo: string; cliente: string; duracionMs: number } | null;
  clientes: ClienteActividad[];
};

/** Rankings sobre pedidos del conjunto (idealmente ya filtrados por periodo). */
export function computeRankings(pedidos: Pedido[], now: Date = new Date()): RankingOperativo {
  const byClient = new Map<string, ClienteActividad>();
  for (const p of pedidos) {
    const key = clienteKey(p);
    const cur = byClient.get(key) ?? {
      key,
      nombre: p.cliente_nombre?.trim() || "Sin nombre",
      compras: 0,
      totalPagado: 0,
      ultimaCompraAt: null,
      msDesdeUltima: null,
    };
    cur.compras += 1;
    if (p.monto_pagado != null && p.monto_pagado > 0) cur.totalPagado += p.monto_pagado;
    if (!cur.ultimaCompraAt || new Date(p.created_at) > new Date(cur.ultimaCompraAt)) {
      cur.ultimaCompraAt = p.created_at;
    }
    byClient.set(key, cur);
  }
  const clients = [...byClient.values()].map((c) => ({
    ...c,
    msDesdeUltima: c.ultimaCompraAt ? now.getTime() - new Date(c.ultimaCompraAt).getTime() : null,
  }));
  const withPay = clients.filter((c) => c.totalPagado > 0);
  const clienteMasPagado = withPay.slice().sort((a, b) => b.totalPagado - a.totalPagado)[0] ?? null;
  const clienteMenosPagado = withPay.slice().sort((a, b) => a.totalPagado - b.totalPagado)[0] ?? null;
  const clienteMasCompras = clients.slice().sort((a, b) => b.compras - a.compras || b.totalPagado - a.totalPagado)[0] ?? null;
  const clienteMenosCompras = clients.slice().sort((a, b) => a.compras - b.compras || a.totalPagado - b.totalPagado)[0] ?? null;

  let pedidoMasRapido: RankingOperativo["pedidoMasRapido"] = null;
  for (const p of pedidos) {
    const dur = productionDurationMs(p);
    if (dur == null || dur < 0) continue;
    if (!pedidoMasRapido || dur < pedidoMasRapido.duracionMs) {
      pedidoMasRapido = {
        codigo: p.codigo,
        cliente: p.cliente_nombre?.trim() || "Sin nombre",
        duracionMs: dur,
      };
    }
  }

  return {
    clienteMasPagado,
    clienteMenosPagado,
    clienteMasCompras,
    clienteMenosCompras,
    pedidoMasRapido,
    clientes: clients.slice().sort((a, b) => (b.msDesdeUltima ?? 0) - (a.msDesdeUltima ?? 0)),
  };
}

export function formatRankingPagado(c: ClienteRanking | null) {
  if (!c || c.totalPagado <= 0) return { title: "—", hint: "Sin pagos registrados en el periodo" };
  return { title: c.nombre, hint: `${formatCOP(c.totalPagado)} · ${c.compras} pedido(s)` };
}

export function formatRankingCompras(c: ClienteRanking | null) {
  if (!c) return { title: "—", hint: "Sin pedidos en el periodo" };
  return { title: c.nombre, hint: `${c.compras} compra(s)${c.totalPagado > 0 ? ` · ${formatCOP(c.totalPagado)}` : ""}` };
}

export type CorteKg = { nombre: string; kg: number };

/** Kilos vendidos por nombre de producto (usa cantidad_real si existe). */
export function kilosPorCorte(
  lineas: { pedido_id: string; nombre: string; unidad: string; cantidad: number; cantidad_real: number | null }[],
  pedidoIds: Set<string> | null,
): CorteKg[] {
  const map = new Map<string, number>();
  for (const l of lineas) {
    if (pedidoIds && !pedidoIds.has(l.pedido_id)) continue;
    if (String(l.unidad).toUpperCase() !== "KG") continue;
    const qty = l.cantidad_real != null && l.cantidad_real >= 0 ? l.cantidad_real : l.cantidad;
    if (!(qty > 0)) continue;
    const name = l.nombre?.trim() || "Sin nombre";
    map.set(name, (map.get(name) ?? 0) + qty);
  }
  return [...map.entries()]
    .map(([nombre, kg]) => ({ nombre, kg: Math.round(kg * 1000) / 1000 }))
    .sort((a, b) => b.kg - a.kg);
}

export function listClientesOptions(pedidos: Pedido[]) {
  const map = new Map<string, string>();
  for (const p of pedidos) {
    const key = clienteKey(p);
    if (!map.has(key)) map.set(key, p.cliente_nombre?.trim() || "Sin nombre");
  }
  return [...map.entries()]
    .map(([key, nombre]) => ({ key, nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

export function filterPedidosByCliente(pedidos: Pedido[], clienteKeyFilter: string | "all") {
  if (!clienteKeyFilter || clienteKeyFilter === "all") return pedidos;
  return pedidos.filter((p) => clienteKey(p) === clienteKeyFilter);
}

export { clienteKey };
