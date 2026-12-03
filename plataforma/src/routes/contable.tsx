import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, PageSkeleton } from "@/components/common/page";
import { PedidosTable } from "@/components/common/pedidos-table";
import { QueueTabs } from "@/components/common/queue-tabs";
import type { PedidoStatus } from "@/lib/pedidos";
import { pedidosQueryOptions, requireRole } from "@/lib/queries";

/** Pedidos ya pagados (liberados por Comercial): registrar el ingreso. */
const INGRESOS: PedidoStatus[] = ["liberado_produccion", "listo_despacho", "notificado_cliente"];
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
  const [tab, setTab] = useState("ingresos");
  const all = [...INGRESOS, ...PROCESADOS] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(all));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    const ingresos = filter(INGRESOS);
    // Sin evento registrar_ingreso aún → priorizar, pero mostramos todos los pagados activos
    return [
      {
        value: "ingresos",
        label: "Pagados / registrar ingreso",
        count: ingresos.length,
        hint: "Comercial ya confirmó el pago. Registra el ingreso contable. El Carnicero puede estar cortando en paralelo.",
        content: (
          <PedidosTable
            pedidos={ingresos}
            emptyTitle="Nada por registrar"
            emptyDescription="Cuando Comercial marque «Ya pagó», aparecerán aquí."
            timer="produccion"
          />
        ),
      },
      {
        value: "procesados",
        label: "Trabajos procesados",
        count: filter(PROCESADOS).length,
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
        description="Registras el ingreso de pedidos ya pagados y cierras el ciclo cuando el corte esté listo."
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
