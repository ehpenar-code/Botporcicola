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
/** Avanzaron en el flujo (carnicero OK / contable / producción). */
const EN_PROCESO: PedidoStatus[] = [
  "stock_verificado",
  "pago_solicitado",
  "comprobante_recibido",
  "liberado_produccion",
  "listo_despacho",
  "notificado_cliente",
];
const HISTORICO: PedidoStatus[] = ["archivado", "rechazado", "cancelado"];

export const Route = createFileRoute("/comercial")({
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
  const allStatuses = [...POR_VERIFICAR, ...POR_AJUSTAR, ...VERIFICADOS, ...EN_PROCESO, ...HISTORICO] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(allStatuses));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    const verificar = filter(POR_VERIFICAR);
    const ajustar = filter(POR_AJUSTAR);
    const verificados = filter(VERIFICADOS);
    const proceso = filter(EN_PROCESO);
    const historico = filter(HISTORICO);
    return [
      {
        value: "verificar",
        label: "Por verificar",
        count: verificar.length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos nuevos que aún no has revisado.</p>
            <p>
              Llegan del bot de WhatsApp o de una captura manual. Abre cada uno, revisa cliente, productos y
              cantidades. Si todo cuadra, márcalo como verificado para que pase al Carnicero. Si está mal, recházalo o
              mándalo a corrección.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={verificar}
            emptyTitle="No hay pedidos por verificar"
            emptyDescription="Crea un pedido demo o espera uno del bot de WhatsApp."
          />
        ),
      },
      {
        value: "ajustar",
        label: "Por ajustar",
        count: ajustar.length,
        hint: (
          <>
            <p className="font-medium text-foreground">El Carnicero encontró faltantes de stock.</p>
            <p>
              Aquí aparecen pedidos donde dijo «hay menos» o «no hay». Contacta al cliente, edita cantidades o quita
              productos, y luego pulsa «Reenviar a carnicero» para que vuelva a confirmar disponibilidad.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={ajustar}
            emptyTitle="Nada por ajustar"
            emptyDescription="Cuando el Carnicero marque «hay menos» o «no hay», aparecerán aquí."
          />
        ),
      },
      {
        value: "verificados",
        label: "Verificados",
        count: verificados.length,
        hint: (
          <>
            <p className="font-medium text-foreground">Ya los aprobaste; ahora esperan stock.</p>
            <p>
              Tu revisión terminó. El Carnicero debe confirmar si hay producto. No cobras ni cortas desde aquí: solo
              esperas. Si el Carnicero reporta faltantes, el pedido volverá a «Por ajustar».
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={verificados}
            emptyTitle="Ningún pedido verificado aún"
            emptyDescription="Cuando pulses «Pedido verificado» o «Reenviar a carnicero», aparecerán aquí."
          />
        ),
      },
      {
        value: "proceso",
        label: "En proceso",
        count: proceso.length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos que ya salieron de tu cola activa.</p>
            <p>
              Están en cobro (Contable), corte (Carnicero) o casi listos. Sirve para seguimiento: aquí no tienes que
              verificar ni ajustar. Si necesitas actuar, abre el pedido y mira las acciones disponibles.
            </p>
          </>
        ),
        content: <PedidosTable pedidos={proceso} emptyTitle="Nada en proceso" timer="cola" />,
      },
      {
        value: "historico",
        label: "Histórico",
        count: historico.length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos ya cerrados.</p>
            <p>
              Archivados (terminaron bien), rechazados o cancelados. Solo consulta: no cambian de estado desde esta
              pestaña.
            </p>
          </>
        ),
        content: <PedidosTable pedidos={historico} timer="ninguno" emptyTitle="Sin histórico aún" />,
      },
    ];
  }, [q.data]);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Comercial"
        description="Tu trabajo: revisar pedidos nuevos y ajustar los que tienen faltantes de stock. El cobro lo hace Contable; el corte, el Carnicero."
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
