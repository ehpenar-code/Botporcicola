import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, Panel } from "@/components/common/page";
import { StatsPeriodToggle } from "@/components/common/stats-period-toggle";
import { STATUS_LABEL, formatDuration } from "@/lib/pedidos";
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

export const Route = createFileRoute("/general/estadisticas")({
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["general"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Estadísticas · Porcicola Ops" }] }),
  component: EstadisticasPage,
});

function EstadisticasPage() {
  const { me } = Route.useRouteContext();
  const [period, setPeriod] = useState<StatsPeriod>("14d");
  const pedidosQ = useQuery(pedidosQueryOptions("all"));
  const compsQ = useQuery(comprobantesStatsQueryOptions);
  const all = pedidosQ.data ?? [];
  const pedidos = useMemo(() => filterPedidosByPeriod(all, period), [all, period]);
  const kpis = computeKpis(pedidos, compsQ.data ?? []);
  const rankings = computeRankings(pedidos);
  const serie = seriePorPeriodo(all, period);
  const dist = distribucionPorStatus(pedidos).map((d) => ({ ...d, nombre: STATUS_LABEL[d.status] }));
  const topPago = formatRankingPagado(rankings.clienteMasPagado);
  const topCompras = formatRankingCompras(rankings.clienteMasCompras);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Estadísticas"
        description="Tiempos de operación, volumen y rankings de clientes. Filtra por periodo."
        actions={<StatsPeriodToggle value={period} onChange={setPeriod} />}
      />
      <PageBody className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <Panel title="Tiempo hasta verificar">
            <p className="text-2xl font-semibold tabular">{formatDuration(kpis.slaVerificacionMs)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Promedio desde que llega el pedido hasta que Comercial lo verifica.
            </p>
          </Panel>
          <Panel title="Tiempo de pago (legacy)">
            <p className="text-2xl font-semibold tabular">{formatDuration(kpis.slaPagoMs)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Promedio desde solicitar pago hasta recibir comprobante (ruta WhatsApp/QR antigua).
            </p>
          </Panel>
          <Panel title="Tiempo de producción">
            <p className="text-2xl font-semibold tabular">{formatDuration(kpis.slaProduccionMs)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Promedio del cronómetro: desde la 1ª verificación comercial hasta «Listo para despacho».
            </p>
          </Panel>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Panel title="Cliente que más ha pagado">
            <p className="text-xl font-semibold">{topPago.title}</p>
            <p className="mt-1 text-xs text-muted-foreground">{topPago.hint}</p>
          </Panel>
          <Panel title="Cliente con más compras">
            <p className="text-xl font-semibold">{topCompras.title}</p>
            <p className="mt-1 text-xs text-muted-foreground">{topCompras.hint}</p>
          </Panel>
          <Panel title="Pedido más rápido">
            <p className="text-xl font-semibold font-mono">
              {rankings.pedidoMasRapido?.codigo ?? "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {rankings.pedidoMasRapido
                ? `${rankings.pedidoMasRapido.cliente} · ${formatDuration(rankings.pedidoMasRapido.duracionMs)} (verificación → listo)`
                : "Sin pedidos terminados en el periodo"}
            </p>
          </Panel>
        </div>

        <Panel title="Pedidos y minutos de producción">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={serie}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line yAxisId="left" type="monotone" dataKey="pedidos" name="Pedidos" stroke="hsl(var(--primary))" strokeWidth={2} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="produccionMin"
                  name="Prod. min (prom)"
                  stroke="hsl(var(--chart-2))"
                  strokeWidth={2}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Pedidos por estado (en el periodo)">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="nombre" tick={{ fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={70} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="total" name="Total" fill="hsl(var(--primary))" radius={2} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </PageBody>
    </RoleLayout>
  );
}
