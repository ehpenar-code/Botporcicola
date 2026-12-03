import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, PageSkeleton } from "@/components/common/page";
import { PedidosTable } from "@/components/common/pedidos-table";
import { QueueTabs } from "@/components/common/queue-tabs";
import type { PedidoStatus } from "@/lib/pedidos";
import { pedidosQueryOptions, requireRole } from "@/lib/queries";

const COBRAR: PedidoStatus[] = ["stock_verificado"];
const PAGO: PedidoStatus[] = ["pago_solicitado", "comprobante_recibido"];
const PRODUCCION: PedidoStatus[] = ["liberado_produccion"];
const CERRAR: PedidoStatus[] = ["listo_despacho", "notificado_cliente"];
const PROCESADOS: PedidoStatus[] = ["archivado"];

export const Route = createFileRoute("/contable")({
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["contable"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Contable · Porcicola Ops" }] }),
  component: ContablePage,
});

function ContablePage() {
  const { me } = Route.useRouteContext();
  const [tab, setTab] = useState("cobrar");
  const all = [...COBRAR, ...PAGO, ...PRODUCCION, ...CERRAR, ...PROCESADOS] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(all));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    return [
      {
        value: "cobrar",
        label: "Por revisar / cobrar",
        count: filter(COBRAR).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Stock ya confirmado: toca pedir el pago.</p>
            <p>
              El Carnicero dijo que hay producto. Revisa el monto, envía al cliente el recibo (cuenta / QR) y solicita
              el pago. Sin esto no se libera el corte.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(COBRAR)}
            emptyTitle="Nada por cobrar"
            emptyDescription="Cuando el Carnicero confirme disponibilidad, aparecerán aquí."
          />
        ),
      },
      {
        value: "pago",
        label: "Esperando / validar pago",
        count: filter(PAGO).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Recibo enviado; esperas o validas el pago.</p>
            <p>
              Cuando el cliente pague (o adjunte comprobante), valida el monto y libera a producción. Si el
              comprobante no cuadra, recházalo para pedir otro.
            </p>
          </>
        ),
        content: <PedidosTable pedidos={filter(PAGO)} emptyTitle="Sin pagos pendientes" />,
      },
      {
        value: "prod",
        label: "En producción",
        count: filter(PRODUCCION).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Ya liberaste; el Carnicero está cortando.</p>
            <p>Solo seguimiento. El cronómetro corre desde que liberaste el pedido.</p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(PRODUCCION)}
            timer="produccion"
            emptyTitle="Nadie está cortando ahora"
          />
        ),
      },
      {
        value: "cerrar",
        label: "Por cerrar",
        count: filter(CERRAR).length,
        hint: (
          <>
            <p className="font-medium text-foreground">El Carnicero ya marcó listo para despacho.</p>
            <p>Notifica al cliente y archiva el pedido para cerrar el ciclo.</p>
          </>
        ),
        content: <PedidosTable pedidos={filter(CERRAR)} emptyTitle="Nada por cerrar" />,
      },
      {
        value: "procesados",
        label: "Trabajos procesados",
        count: filter(PROCESADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos archivados.</p>
            <p>Consulta histórica: el flujo ya terminó.</p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(PROCESADOS)}
            timer="duracion"
            emptyTitle="Aún no hay trabajos procesados"
          />
        ),
      },
    ];
  }, [q.data]);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Contable"
        description="Tras el stock OK: solicitas el pago, lo validas y liberas el corte. Al final notificas y archivas."
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
