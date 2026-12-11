import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, PageSkeleton } from "@/components/common/page";
import { PedidosTable } from "@/components/common/pedidos-table";
import { QueueTabs } from "@/components/common/queue-tabs";
import type { PedidoStatus } from "@/lib/pedidos";
import { pedidosQueryOptions, requireRole } from "@/lib/queries";

/** Stock OK; Comercial aún no marcó pago (o legacy). */
const ESPERA_COMERCIAL: PedidoStatus[] = ["stock_verificado", "pago_solicitado", "comprobante_recibido"];
/** Comercial marcó «Pago listo»: Contable verifica. */
const POR_VERIFICAR_PAGO: PedidoStatus[] = ["pago_marcado"];
/** Pago verificado: Comercial puede cerrar con listo despacho. */
const PAGADOS: PedidoStatus[] = ["liberado_produccion"];
const PROCESADOS: PedidoStatus[] = ["listo_despacho", "notificado_cliente", "archivado"];

export const Route = createFileRoute("/contable/")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["contable"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Contable · Porcicola Ops" }] }),
  component: ContablePage,
});

function ContablePage() {
  const { me } = Route.useRouteContext();
  const [tab, setTab] = useState("verificar");
  const all = [...ESPERA_COMERCIAL, ...POR_VERIFICAR_PAGO, ...PAGADOS, ...PROCESADOS] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(all));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    return [
      {
        value: "verificar",
        label: "Por verificar pago",
        count: filter(POR_VERIFICAR_PAGO).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Comercial ya marcó «Pago listo».</p>
            <p>
              Abre el pedido y pulsa <strong>Pago verificado</strong>. Así Comercial podrá marcar listo para despacho.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(POR_VERIFICAR_PAGO)}
            timer="produccion"
            emptyTitle="Nada por verificar"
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
            <p>Cuando marque «Pago listo», el pedido pasa a «Por verificar pago».</p>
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
        value: "pagados",
        label: "Pago verificado",
        count: filter(PAGADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Ya verificaste el pago.</p>
            <p>Comercial debe marcar «Listo para despacho» para terminar el proceso.</p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(PAGADOS)}
            timer="produccion"
            emptyTitle="Ningún pago verificado aún"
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
            <p>Comercial ya marcó listo para despacho. Solo consulta.</p>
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
        description="Verificas el pago que marcó Comercial («Pago verificado»). Las notificaciones avisan cuando llega un cobro."
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
