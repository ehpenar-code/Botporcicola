import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, PageSkeleton } from "@/components/common/page";
import { PedidosTable } from "@/components/common/pedidos-table";
import { QueueTabs } from "@/components/common/queue-tabs";
import type { PedidoStatus } from "@/lib/pedidos";
import { pedidosQueryOptions, requireRole } from "@/lib/queries";

/** Comercial aún no marcó pago (legacy / en espera). */
const ESPERA_COMERCIAL: PedidoStatus[] = ["stock_verificado", "pago_solicitado", "comprobante_recibido"];
/** Ya pagados: cronómetro activo; Comercial marca listo. */
const PAGADOS: PedidoStatus[] = ["liberado_produccion"];
/** Terminados: «Listo para despacho» basta; sin paso de cierre Contable. */
const PROCESADOS: PedidoStatus[] = ["listo_despacho", "notificado_cliente", "archivado"];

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
  const [tab, setTab] = useState("pagados");
  const all = [...ESPERA_COMERCIAL, ...PAGADOS, ...PROCESADOS] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(all));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    return [
      {
        value: "pagados",
        label: "Pagados / en producción",
        count: filter(PAGADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Comercial ya marcó «Pago listo».</p>
            <p>
              El cronómetro corre desde la verificación comercial. Cuando Comercial marque{" "}
              <strong>Listo para despacho</strong>, el trabajo queda terminado (aparece en «Terminados»).
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(PAGADOS)}
            timer="produccion"
            emptyTitle="Ningún pago confirmado aún"
            emptyDescription="Cuando Comercial pulse «Pago listo», aparecerán aquí."
          />
        ),
      },
      {
        value: "espera",
        label: "Espera cobro comercial",
        count: filter(ESPERA_COMERCIAL).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Stock OK; Comercial está cobrando.</p>
            <p>Cuando Comercial marque el pago, el pedido pasa a «Pagados / en producción».</p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(ESPERA_COMERCIAL)}
            emptyTitle="Nada en espera"
            emptyDescription="Pedidos con stock confirmado esperando el cobro de Comercial."
            timer="produccion"
          />
        ),
      },
      {
        value: "procesados",
        label: "Terminados",
        count: filter(PROCESADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Trabajo terminado.</p>
            <p>
              Comercial ya marcó listo para despacho (o el pedido quedó archivado). Aquí ves la duración de
              producción. No hay más acciones.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(PROCESADOS)}
            timer="duracion"
            emptyTitle="Aún no hay trabajos terminados"
          />
        ),
      },
    ];
  }, [q.data]);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Contable"
        description="Consultas pagos y el cronómetro. «Listo para despacho» de Comercial da el trabajo por terminado."
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
