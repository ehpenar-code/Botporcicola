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
/** Ya pagados: cronómetro activo; Comercial o Contable marcan listo. */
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
        label: "Pagados / en producción",
        count: filter(PAGADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Comercial ya marcó «Pago listo».</p>
            <p>
              El cronómetro corre desde la verificación comercial. Tú o Comercial pueden marcar{" "}
              <strong>Listo para despacho</strong>; luego el pedido pasa a «Por cerrar».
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
        value: "cerrar",
        label: "Por cerrar",
        count: filter(CERRAR).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Ya marcados listos para despacho.</p>
            <p>Notifica al cliente y archiva el pedido para dejarlo terminado.</p>
          </>
        ),
        content: <PedidosTable pedidos={filter(CERRAR)} emptyTitle="Nada por cerrar" timer="duracion" />,
      },
      {
        value: "procesados",
        label: "Terminados",
        count: filter(PROCESADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos archivados / terminados.</p>
            <p>El ciclo completo ya acabó. Aquí ves la duración total de producción.</p>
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
        description="Ves lo pagado con cronómetro de producción, puedes marcar listo para despacho y cierras el pedido."
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
