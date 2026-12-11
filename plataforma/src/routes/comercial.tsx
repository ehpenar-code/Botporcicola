import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, PageSkeleton } from "@/components/common/page";
import { PedidosTable } from "@/components/common/pedidos-table";
import { QueueTabs } from "@/components/common/queue-tabs";
import { CrearPedidoDemoButton, CrearPedidoManualButton } from "@/components/pedido/crear-pedido";
import type { PedidoStatus } from "@/lib/pedidos";
import { pedidosQueryOptions, requireRole } from "@/lib/queries";

/** Nuevos pedidos del bot / captura. */
const POR_VERIFICAR: PedidoStatus[] = ["capturado"];
/** Carnicero reportó faltantes: contactar cliente, editar y reenviar. */
const POR_AJUSTAR: PedidoStatus[] = ["en_correccion"];
/** Ya verificados por Comercial; esperan stock del Carnicero. */
const VERIFICADOS: PedidoStatus[] = ["verificado_comercial"];
/** Carnicero confirmó stock: cobrar y marcar pago listo. */
const POR_COBRAR: PedidoStatus[] = ["stock_verificado"];
/** Pago marcado: esperando Contable. */
const ESPERA_CONTABLE: PedidoStatus[] = ["pago_marcado"];
/** Contable verificó: marcar listo para despacho. */
const EN_PRODUCCION: PedidoStatus[] = ["liberado_produccion"];
/** Legacy cobro WhatsApp / QR. */
const EN_CIERRE: PedidoStatus[] = ["pago_solicitado", "comprobante_recibido"];
/** Terminados: listo para despacho cierra el trabajo. */
const HISTORICO: PedidoStatus[] = ["listo_despacho", "notificado_cliente", "archivado", "rechazado", "cancelado"];

export const Route = createFileRoute("/comercial")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["comercial"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Comercial · Porcicola Ops" }] }),
  component: ComercialPage,
});

function ComercialPage() {
  const { me } = Route.useRouteContext();
  const [tab, setTab] = useState("verificar");
  const allStatuses = [
    ...POR_VERIFICAR,
    ...POR_AJUSTAR,
    ...VERIFICADOS,
    ...POR_COBRAR,
    ...ESPERA_CONTABLE,
    ...EN_PRODUCCION,
    ...EN_CIERRE,
    ...HISTORICO,
  ] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(allStatuses));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    return [
      {
        value: "verificar",
        label: "Por verificar",
        count: filter(POR_VERIFICAR).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos nuevos que aún no has revisado.</p>
            <p>
              Llegan del bot de WhatsApp o de una captura manual. Abre cada uno, revisa cliente, productos y
              cantidades. Si todo cuadra, márcalo como verificado: ahí arranca el cronómetro de producción.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(POR_VERIFICAR)}
            emptyTitle="No hay pedidos por verificar"
            emptyDescription="Crea un pedido demo o espera uno del bot de WhatsApp."
          />
        ),
      },
      {
        value: "ajustar",
        label: "Por ajustar",
        count: filter(POR_AJUSTAR).length,
        hint: (
          <>
            <p className="font-medium text-foreground">El Carnicero encontró faltantes de stock.</p>
            <p>
              Contacta al cliente, edita cantidades o quita productos, y luego «Reenviar a carnicero».
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(POR_AJUSTAR)}
            emptyTitle="Nada por ajustar"
            emptyDescription="Cuando el Carnicero marque «hay menos» o «no hay», aparecerán aquí."
          />
        ),
      },
      {
        value: "verificados",
        label: "En stock",
        count: filter(VERIFICADOS).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Ya los aprobaste; el cronómetro ya corre.</p>
            <p>Esperan que el Carnicero pulse «Hecho». Luego aparecen en «Por cobrar» con el precio real.</p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(VERIFICADOS)}
            emptyTitle="Nadie esperando stock"
            emptyDescription="Cuando pulses «Pedido verificado» o «Reenviar a carnicero», aparecerán aquí."
            timer="produccion"
          />
        ),
      },
      {
        value: "cobrar",
        label: "Por cobrar",
        count: filter(POR_COBRAR).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Stock OK: cobra al cliente y marca «Pago listo».</p>
            <p>
              Abre el pedido, revisa cantidad real y valor a cobrar. Cuando el cliente pague, pulsa{" "}
              <strong>Pago listo</strong>. Contable deberá verificar el cobro.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(POR_COBRAR)}
            emptyTitle="Nada por cobrar"
            emptyDescription="Cuando el Carnicero pulse «Hecho», aparecerán aquí con el precio real."
            timer="produccion"
          />
        ),
      },
      {
        value: "espera-contable",
        label: "Espera Contable",
        count: filter(ESPERA_CONTABLE).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Ya marcaste «Pago listo».</p>
            <p>Contable debe pulsar <strong>Pago verificado</strong>. Te avisará una notificación.</p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(ESPERA_CONTABLE)}
            emptyTitle="Nada esperando Contable"
            timer="produccion"
          />
        ),
      },
      {
        value: "produccion",
        label: "Listo para cerrar",
        count: filter(EN_PRODUCCION).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Contable ya verificó el pago.</p>
            <p>
              Marca <strong>Listo para despacho</strong>: detiene el cronómetro y termina el trabajo (notifica a todos).
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(EN_PRODUCCION)}
            emptyTitle="Nada por cerrar"
            emptyDescription="Cuando Contable verifique el pago, aparecerán aquí."
            timer="produccion"
          />
        ),
      },
      {
        value: "proceso",
        label: "Cobro legacy",
        count: filter(EN_CIERRE).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pasos antiguos de cobro (WhatsApp / QR).</p>
            <p>Solo si quedó algún pedido en esa ruta. El flujo normal es «Pago listo».</p>
          </>
        ),
        content: <PedidosTable pedidos={filter(EN_CIERRE)} emptyTitle="Nada en cobro legacy" timer="cola" />,
      },
      {
        value: "historico",
        label: "Terminados",
        count: filter(HISTORICO).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Trabajo terminado.</p>
            <p>Listos para despacho, archivados, rechazados o cancelados. Solo consulta.</p>
          </>
        ),
        content: <PedidosTable pedidos={filter(HISTORICO)} timer="duracion" emptyTitle="Sin terminados aún" />,
      },
    ];
  }, [q.data]);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Comercial"
        description="Verifica, cobra («Pago listo»), esperas verificación de Contable y cierras con «Listo para despacho»."
        actions={
          <>
            <CrearPedidoDemoButton />
            <CrearPedidoManualButton />
          </>
        }
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
