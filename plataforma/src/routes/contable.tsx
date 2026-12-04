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
/** Ya pagados por Comercial: Carnicero cortando. */
const PAGADOS: PedidoStatus[] = ["liberado_produccion"];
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
  const [tab, setTab] = useState("pagados");
  const all = [...ESPERA_COMERCIAL, ...PAGADOS, ...CERRAR, ...PROCESADOS] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(all));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    return [
      {
        value: "pagados",
        label: "Pagados / en corte",
        count: filter(PAGADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Comercial ya marcó «Pago listo».</p>
            <p>
              Estos pedidos están pagados. El Carnicero está cortando. Cuando marque listo para despacho, pásalos a
              «Por cerrar».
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
            <p>No hace falta que cobres tú. Cuando Comercial marque el pago, el pedido pasa a «Pagados / en corte».</p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(ESPERA_COMERCIAL)}
            emptyTitle="Nada en espera"
            emptyDescription="Pedidos con stock confirmado esperando el cobro de Comercial."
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
            <p>Notifica al cliente y archiva el pedido para dejarlo terminado.</p>
          </>
        ),
        content: <PedidosTable pedidos={filter(CERRAR)} emptyTitle="Nada por cerrar" />,
      },
      {
        value: "procesados",
        label: "Terminados",
        count: filter(PROCESADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos archivados / terminados.</p>
            <p>El ciclo completo (stock, pago, corte y cierre) ya acabó.</p>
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
        description="Comercial marca el pago. Tú ves lo pagado en corte y cierras cuando el Carnicero termina."
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
