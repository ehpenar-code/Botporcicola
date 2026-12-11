import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, Panel } from "@/components/common/page";
import { StatsPeriodToggle } from "@/components/common/stats-period-toggle";
import { PedidosTable } from "@/components/common/pedidos-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { STATUS_LABEL, formatCOP, formatDuration } from "@/lib/pedidos";
import {
  comprobantesStatsQueryOptions,
  lineasStatsQueryOptions,
  pedidosQueryOptions,
  requireRole,
} from "@/lib/queries";
import {
  computeKpis,
  computeRankings,
  distribucionPorStatus,
  filterPedidosByCliente,
  filterPedidosByPeriod,
  formatRankingCompras,
  formatRankingPagado,
  kilosPorCorte,
  listClientesOptions,
  seriePorPeriodo,
  type StatsPeriod,
} from "@/lib/stats";

export const Route = createFileRoute("/general/estadisticas")({
  ssr: false,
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
  const [clienteFilter, setClienteFilter] = useState<string>("all");
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [corteDesde, setCorteDesde] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 13);
    return d.toISOString().slice(0, 10);
  });
  const [corteHasta, setCorteHasta] = useState(today);

  const pedidosQ = useQuery(pedidosQueryOptions("all"));
  const compsQ = useQuery(comprobantesStatsQueryOptions);
  const lineasQ = useQuery(lineasStatsQueryOptions);
  const all = pedidosQ.data ?? [];
  const enPeriodo = useMemo(() => filterPedidosByPeriod(all, period), [all, period]);
  const pedidos = useMemo(() => filterPedidosByCliente(enPeriodo, clienteFilter), [enPeriodo, clienteFilter]);
  const kpis = computeKpis(pedidos, compsQ.data ?? []);
  const rankings = computeRankings(pedidos);
  const serie = seriePorPeriodo(filterPedidosByCliente(all, clienteFilter), period);
  const dist = distribucionPorStatus(pedidos).map((d) => ({ ...d, nombre: STATUS_LABEL[d.status] }));
  const topPago = formatRankingPagado(rankings.clienteMasPagado);
  const lowPago = formatRankingPagado(rankings.clienteMenosPagado);
  const topCompras = formatRankingCompras(rankings.clienteMasCompras);
  const lowCompras = formatRankingCompras(rankings.clienteMenosCompras);
  const clientesOpts = useMemo(() => listClientesOptions(all), [all]);

  const cortes = useMemo(() => {
    const a = new Date(`${corteDesde}T00:00:00`).getTime();
    const b = new Date(`${corteHasta}T23:59:59.999`).getTime();
    const ids = new Set(
      all.filter((p) => {
        const t = new Date(p.created_at).getTime();
        return t >= a && t <= b;
      }).map((p) => p.id),
    );
    return kilosPorCorte(lineasQ.data ?? [], ids);
  }, [all, lineasQ.data, corteDesde, corteHasta]);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Estadísticas"
        description="Clientes, tiempos, kilos por corte y filtro por cliente. Filtra el periodo general arriba."
        actions={<StatsPeriodToggle value={period} onChange={setPeriod} />}
      />
      <PageBody className="space-y-6">
        <Panel title="Filtro por cliente">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="cliente-filter">Ver pedidos de un solo cliente</Label>
              <select
                id="cliente-filter"
                className="flex h-10 w-full min-w-[240px] rounded-md border border-input bg-background px-3 text-sm"
                value={clienteFilter}
                onChange={(e) => setClienteFilter(e.target.value)}
              >
                <option value="all">Todos los clientes</option>
                {clientesOpts.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">
              Afecta KPIs, rankings y la tabla de pedidos del cliente (abajo).
            </p>
          </div>
        </Panel>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Panel title="Más compró (dinero)">
            <p className="text-xl font-semibold">{topPago.title}</p>
            <p className="mt-1 text-xs text-muted-foreground">{topPago.hint}</p>
          </Panel>
          <Panel title="Menos compró (dinero)">
            <p className="text-xl font-semibold">{lowPago.title}</p>
            <p className="mt-1 text-xs text-muted-foreground">{lowPago.hint}</p>
          </Panel>
          <Panel title="Más pedidos (cantidad)">
            <p className="text-xl font-semibold">{topCompras.title}</p>
            <p className="mt-1 text-xs text-muted-foreground">{topCompras.hint}</p>
          </Panel>
          <Panel title="Menos pedidos">
            <p className="text-xl font-semibold">{lowCompras.title}</p>
            <p className="mt-1 text-xs text-muted-foreground">{lowCompras.hint}</p>
          </Panel>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Panel title="Tiempo hasta verificar">
            <p className="text-2xl font-semibold tabular">{formatDuration(kpis.slaVerificacionMs)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Desde llegada hasta verificación comercial.</p>
          </Panel>
          <Panel title="Tiempo de pago (legacy)">
            <p className="text-2xl font-semibold tabular">{formatDuration(kpis.slaPagoMs)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Ruta WhatsApp/QR antigua.</p>
          </Panel>
          <Panel title="Tiempo de producción">
            <p className="text-2xl font-semibold tabular">{formatDuration(kpis.slaProduccionMs)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Verificación → listo para despacho.</p>
          </Panel>
        </div>

        <Panel title="Tiempo desde la última compra (todos los clientes)">
          {rankings.clientes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin clientes en el periodo.</p>
          ) : (
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-2 font-medium">Cliente</th>
                    <th className="py-2 pr-2 font-medium">Pedidos</th>
                    <th className="py-2 pr-2 font-medium">Pagado</th>
                    <th className="py-2 font-medium">Desde última compra</th>
                  </tr>
                </thead>
                <tbody>
                  {rankings.clientes.map((c) => (
                    <tr key={c.key} className="border-t">
                      <td className="py-2 pr-2 font-medium">{c.nombre}</td>
                      <td className="py-2 pr-2 tabular">{c.compras}</td>
                      <td className="py-2 pr-2 tabular">{c.totalPagado > 0 ? formatCOP(c.totalPagado) : "—"}</td>
                      <td className="py-2 tabular">{formatDuration(c.msDesdeUltima)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Kilos por corte de cerdo" className="lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="corte-desde">Desde</Label>
                <Input id="corte-desde" type="date" value={corteDesde} onChange={(e) => setCorteDesde(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="corte-hasta">Hasta</Label>
                <Input id="corte-hasta" type="date" value={corteHasta} onChange={(e) => setCorteHasta(e.target.value)} />
              </div>
            </div>
            <div className="h-80">
              {cortes.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin kilos KG en ese rango.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cortes}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="nombre" tick={{ fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={80} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => [`${v} kg`, "Kilos"]} />
                    <Bar dataKey="kg" name="Kilos" fill="hsl(var(--primary))" radius={2} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>
          <Panel title="Ranking cortes (más → menos)">
            {cortes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin datos.</p>
            ) : (
              <ol className="space-y-2">
                {cortes.map((c, i) => (
                  <li key={c.nombre} className="flex items-baseline justify-between gap-2 border-b border-border/60 pb-2 text-sm last:border-0">
                    <span>
                      <span className="mr-2 font-mono text-xs text-muted-foreground">{i + 1}.</span>
                      {c.nombre}
                    </span>
                    <span className="font-semibold tabular">{c.kg} kg</span>
                  </li>
                ))}
              </ol>
            )}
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

        {clienteFilter !== "all" ? (
          <Panel title="Pedidos del cliente seleccionado">
            <PedidosTable
              pedidos={pedidos}
              emptyTitle="Sin pedidos de este cliente en el periodo"
              timer="duracion"
            />
          </Panel>
        ) : null}
      </PageBody>
    </RoleLayout>
  );
}
