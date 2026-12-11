import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, Panel } from "@/components/common/page";
import { StatsPeriodToggle } from "@/components/common/stats-period-toggle";
import { Button } from "@/components/ui/button";
import { CrearPedidoDemoButton } from "@/components/pedido/crear-pedido";
import { formatDuration } from "@/lib/pedidos";
import { STATUS_LABEL } from "@/lib/pedidos";
import { comprobantesStatsQueryOptions, pedidosQueryOptions, requireRole } from "@/lib/queries";
import {
  computeKpis,
  computeRankings,
  distribucionPorStatus,
  filterPedidosByPeriod,
  formatRankingCompras,
  formatRankingPagado,
  seriePorPeriodo,
  type StatsPeriod,
} from "@/lib/stats";

export const Route = createFileRoute("/general/")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["general"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Panel general · Porcicola Ops" }] }),
  component: GeneralDashboard,
});

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-md border bg-card p-4 shadow-card">
      <p className="label-caps text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function GeneralDashboard() {
  const { me } = Route.useRouteContext();
  const [period, setPeriod] = useState<StatsPeriod>("14d");
  const pedidosQ = useQuery(pedidosQueryOptions("all"));
  const compsQ = useQuery(comprobantesStatsQueryOptions);
  const all = pedidosQ.data ?? [];
  const pedidosPeriodo = useMemo(() => filterPedidosByPeriod(all, period), [all, period]);
  const kpis = computeKpis(all, compsQ.data ?? []);
  const kpisPeriodo = computeKpis(pedidosPeriodo, compsQ.data ?? []);
  const rankings = computeRankings(pedidosPeriodo);
  const serie = seriePorPeriodo(all, period);
  const dist = distribucionPorStatus(pedidosPeriodo).map((d) => ({
    ...d,
    nombre: STATUS_LABEL[d.status],
  }));
  const topPago = formatRankingPagado(rankings.clienteMasPagado);
  const topCompras = formatRankingCompras(rankings.clienteMasCompras);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Panel general"
        description="Visión completa de la operación, accesos y métricas."
        actions={
          <>
            <CrearPedidoDemoButton />
            <Button asChild variant="outline">
              <Link to="/general/usuarios">Usuarios</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/general/estadisticas">Estadísticas</Link>
            </Button>
          </>
        }
      />
      <PageBody className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Capturados hoy" value={String(kpis.capturadosHoy)} hint="Pedidos creados en el día" />
          <StatCard label="Por verificar" value={String(kpis.porVerificar)} hint="Cola Comercial: capturado" />
          <StatCard label="Esperando pago" value={String(kpis.esperandoPago)} hint="Stock / cobro pendiente" />
          <StatCard label="En producción" value={String(kpis.enProduccion)} hint="Pago listo, aún no «listo despacho»" />
          <StatCard label="Archivados hoy" value={String(kpis.archivadosHoy)} hint="Cerrados hoy (si aplica)" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Rankings y gráficas según periodo</p>
          <StatsPeriodToggle value={period} onChange={setPeriod} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            label="Tiempo hasta verificar"
            value={formatDuration(kpisPeriodo.slaVerificacionMs)}
            hint="Promedio: llega el pedido → Comercial lo verifica"
          />
          <StatCard
            label="Tiempo de pago (legacy)"
            value={formatDuration(kpisPeriodo.slaPagoMs)}
            hint="Solicitar pago → comprobante (ruta QR antigua)"
          />
          <StatCard
            label="Tiempo de producción"
            value={formatDuration(kpisPeriodo.slaProduccionMs)}
            hint="Promedio del cronómetro: verificación → listo despacho"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Cliente que más pagó" value={topPago.title} hint={topPago.hint} />
          <StatCard label="Cliente con más compras" value={topCompras.title} hint={topCompras.hint} />
          <StatCard
            label="Pedido más rápido"
            value={rankings.pedidoMasRapido?.codigo ?? "—"}
            hint={
              rankings.pedidoMasRapido
                ? `${rankings.pedidoMasRapido.cliente} · ${formatDuration(rankings.pedidoMasRapido.duracionMs)}`
                : "Sin pedidos terminados en el periodo"
            }
          />
          <StatCard
            label="% comprobantes rechazados"
            value={kpis.pctComprobantesRechazados == null ? "—" : `${kpis.pctComprobantesRechazados.toFixed(0)}%`}
            hint="Sobre comprobantes ya resueltos (todos)"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Pedidos por periodo">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={serie}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="pedidos" name="Pedidos" fill="hsl(var(--primary))" radius={2} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel title="Distribución por estado (periodo)">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dist} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="nombre" width={120} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="total" name="Total" fill="hsl(var(--chart-2))" radius={2} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
        <Panel title="Atajos de colas">
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/comercial">Cola comercial</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/contable">Cola contable</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/carnicero">Cola carnicero</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/general/pedidos">Todos los pedidos</Link>
            </Button>
          </div>
        </Panel>
      </PageBody>
    </RoleLayout>
  );
}
