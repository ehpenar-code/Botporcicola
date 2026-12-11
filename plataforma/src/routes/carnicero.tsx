import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, PageSkeleton } from "@/components/common/page";
import { PedidosTable } from "@/components/common/pedidos-table";
import { QueueTabs } from "@/components/common/queue-tabs";
import type { PedidoStatus } from "@/lib/pedidos";
import { pedidosQueryOptions, requireRole } from "@/lib/queries";

const STOCK: PedidoStatus[] = ["verificado_comercial"];
/** Pedidos donde el carnicero ya dio «Hecho» (su parte terminó). */
const HECHOS: PedidoStatus[] = [
  "stock_verificado",
  "pago_marcado",
  "pago_solicitado",
  "comprobante_recibido",
  "liberado_produccion",
  "listo_despacho",
  "notificado_cliente",
  "archivado",
];

export const Route = createFileRoute("/carnicero")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["carnicero"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Carnicero · Porcicola Ops" }] }),
  component: CarniceroPage,
});

function CarniceroPage() {
  const { me } = Route.useRouteContext();
  const [tab, setTab] = useState("stock");
  const all = [...STOCK, ...HECHOS] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(all));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    return [
      {
        value: "stock",
        label: "Por verificar",
        count: filter(STOCK).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Tu tarea: confirmar stock y peso.</p>
            <p>
              Abre el pedido, marca cada producto (Disponible / Hay menos / No hay) e ingresa el peso. Cuando
              termines, pulsa <strong>Hecho</strong>. Si todo está OK pasa a cobro; si faltan cosas, vuelve a
              Comercial.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(STOCK)}
            showMoney={true}
            emptyTitle="Nada por verificar"
            emptyDescription="Cuando Comercial verifique un pedido, aparecerá aquí."
          />
        ),
      },
      {
        value: "hechos",
        label: "Ya hechos",
        count: filter(HECHOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos donde ya diste «Hecho».</p>
            <p>
              Tu parte terminó. Comercial cobra y marca listo para despacho (con eso el trabajo queda terminado).
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(HECHOS)}
            showMoney={true}
            timer="ninguno"
            readOnlyHint="Solo lectura: el cronómetro y «Listo para despacho» los ven Comercial y Contable."
            emptyTitle="Aún no has confirmado stock"
          />
        ),
      },
    ];
  }, [q.data]);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Carnicero"
        description="Confirmas stock y peso real. Al pulsar «Hecho» termina tu parte del pedido."
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
