import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueries, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, PageSkeleton, Panel } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { isDemoMode } from "@/lib/demo-mode";
import { getDemoPedidoDetail, listDemoPedidos } from "@/lib/demo-store";
import {
  buildFactura,
  downloadTextFile,
  facturaFilename,
  resumenFacturaLabel,
  serializeFacturas,
  type FacturaExportFormat,
  type FacturaPayload,
} from "@/lib/factura-export";
import { formatCOP, STATUS_LABEL, type Pedido, type PedidoStatus } from "@/lib/pedidos";
import { pedidosQueryOptions, requireRole } from "@/lib/queries";
import { cn } from "@/lib/utils";

const FACTURABLES: PedidoStatus[] = [
  "pago_marcado",
  "liberado_produccion",
  "listo_despacho",
  "notificado_cliente",
  "archivado",
  "pago_solicitado",
  "comprobante_recibido",
];

const FORMATS: { id: FacturaExportFormat; label: string }[] = [
  { id: "json", label: "JSON" },
  { id: "csv", label: "CSV" },
  { id: "xls", label: "Excel (.xls)" },
  { id: "tsv", label: "TSV" },
];

export const Route = createFileRoute("/contable/facturas")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["contable"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Facturas · Contable" }] }),
  component: FacturasPage,
});

function dayStart(isoDate: string) {
  return new Date(`${isoDate}T00:00:00`);
}
function dayEnd(isoDate: string) {
  return new Date(`${isoDate}T23:59:59.999`);
}

async function loadLineas(pedidoId: string) {
  if (isDemoMode()) return getDemoPedidoDetail(pedidoId)?.lineas ?? [];
  const { data, error } = await supabase.from("pedido_lineas").select("*").eq("pedido_id", pedidoId).order("orden");
  if (error) throw error;
  return data ?? [];
}

function FacturasPage() {
  const { me } = Route.useRouteContext();
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [desde, setDesde] = useState(today);
  const [hasta, setHasta] = useState(today);
  const [format, setFormat] = useState<FacturaExportFormat>("csv");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const q = useQuery(pedidosQueryOptions(FACTURABLES));
  const all = q.data ?? (isDemoMode() ? listDemoPedidos(FACTURABLES) : []);

  const filtrados = useMemo(() => {
    const a = dayStart(desde).getTime();
    const b = dayEnd(hasta).getTime();
    return all.filter((p) => {
      const t = new Date(p.created_at).getTime();
      return t >= a && t <= b;
    });
  }, [all, desde, hasta]);

  const details = useQueries({
    queries: filtrados.map((p) => ({
      queryKey: ["factura-lineas", p.id],
      queryFn: () => loadLineas(p.id),
      staleTime: 60_000,
    })),
  });

  const lineasById = useMemo(() => {
    const map = new Map<string, Awaited<ReturnType<typeof loadLineas>>>();
    filtrados.forEach((p, i) => {
      map.set(p.id, details[i]?.data ?? []);
    });
    return map;
  }, [filtrados, details]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selected.size === filtrados.length) setSelected(new Set());
    else setSelected(new Set(filtrados.map((p) => p.id)));
  }

  async function buildPayloads(ids: string[]): Promise<FacturaPayload[]> {
    const out: FacturaPayload[] = [];
    for (const id of ids) {
      const pedido = all.find((p) => p.id === id);
      if (!pedido) continue;
      let lineas = lineasById.get(id);
      if (!lineas?.length) lineas = await loadLineas(id);
      out.push(buildFactura(pedido, lineas));
    }
    return out;
  }

  async function downloadIds(ids: string[]) {
    if (!ids.length) {
      toast.message("Selecciona al menos una factura");
      return;
    }
    setBusy(true);
    try {
      const payloads = await buildPayloads(ids);
      const ser = serializeFacturas(payloads, format);
      downloadTextFile(facturaFilename(payloads, format), ser.body, ser.mime);
      toast.success(`Descargado (${payloads.length}) en ${format.toUpperCase()}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo exportar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Facturas / exportaciones"
        description="Descarga facturas por compra o por rango de fechas (JSON, CSV, Excel). Pensado para conectar luego con Siesa."
      />
      <PageBody className="space-y-4">
        <Panel title="Filtro y formato">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="desde">Desde</Label>
              <Input id="desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="hasta">Hasta</Label>
              <Input id="hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Formato</Label>
              <div className="flex flex-wrap gap-1">
                {FORMATS.map((f) => (
                  <Button
                    key={f.id}
                    type="button"
                    size="sm"
                    variant={format === f.id ? "default" : "outline"}
                    onClick={() => setFormat(f.id)}
                  >
                    {f.label}
                  </Button>
                ))}
              </div>
            </div>
            <Button type="button" disabled={busy || !selected.size} onClick={() => void downloadIds([...selected])}>
              <Download className="size-4" />
              Descargar seleccionadas ({selected.size})
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !filtrados.length}
              onClick={() => void downloadIds(filtrados.map((p) => p.id))}
            >
              Descargar todas del rango ({filtrados.length})
            </Button>
          </div>
        </Panel>

        {q.isLoading ? (
          <PageSkeleton />
        ) : (
          <Panel title={`Pedidos en rango (${filtrados.length})`}>
            <div className="mb-3 flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={toggleAll}>
                {selected.size === filtrados.length && filtrados.length ? "Quitar todas" : "Seleccionar todas"}
              </Button>
              <p className="text-xs text-muted-foreground">Marca las que quieras exportar ese día / rango.</p>
            </div>
            {filtrados.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay pedidos facturables en ese rango.</p>
            ) : (
              <ul className="divide-y rounded-md border">
                {filtrados.map((p) => (
                  <FacturaRow
                    key={p.id}
                    pedido={p}
                    checked={selected.has(p.id)}
                    onToggle={() => toggle(p.id)}
                    onDownloadOne={() => void downloadIds([p.id])}
                    busy={busy}
                  />
                ))}
              </ul>
            )}
          </Panel>
        )}
      </PageBody>
    </RoleLayout>
  );
}

function FacturaRow({
  pedido,
  checked,
  onToggle,
  onDownloadOne,
  busy,
}: {
  pedido: Pedido;
  checked: boolean;
  onToggle: () => void;
  onDownloadOne: () => void;
  busy: boolean;
}) {
  return (
    <li className={cn("flex flex-wrap items-center gap-3 px-3 py-2", checked && "bg-primary/5")}>
      <input type="checkbox" className="size-4" checked={checked} onChange={onToggle} aria-label={`Seleccionar ${pedido.codigo}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{resumenFacturaLabel(pedido)}</p>
        <p className="text-xs text-muted-foreground">
          {new Date(pedido.created_at).toLocaleString("es-CO")} · {STATUS_LABEL[pedido.status]} · estimado{" "}
          {formatCOP(pedido.monto_estimado)}
        </p>
      </div>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onDownloadOne}>
        <Download className="size-3.5" /> Una
      </Button>
    </li>
  );
}
