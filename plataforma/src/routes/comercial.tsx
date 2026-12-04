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
/** Ya pagados / en corte o cierre. */
const EN_PROCESO: PedidoStatus[] = [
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
  const allStatuses = [
    ...POR_VERIFICAR,
    ...POR_AJUSTAR,
    ...VERIFICADOS,
    ...POR_COBRAR,
    ...EN_PROCESO,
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
              cantidades. Si todo cuadra, márcalo como verificado para que pase al Carnicero.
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
            <p className="font-medium text-foreground">Ya los aprobaste; esperan stock del Carnicero.</p>
            <p>Cuando el Carnicero confirme disponibilidad, aparecerán en «Por cobrar» con el precio real.</p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(VERIFICADOS)}
            emptyTitle="Nadie esperando stock"
            emptyDescription="Cuando pulses «Pedido verificado» o «Reenviar a carnicero», aparecerán aquí."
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
              Abre el pedido, revisa cantidad real y valor a cobrar. Cuando el cliente pague (Nequi, efectivo, etc.),
              pulsa <strong>Pago listo</strong>. Así Contable lo ve pagado y el Carnicero puede cortar.
            </p>
          </>
        ),
        content: (
          <PedidosTable
            pedidos={filter(POR_COBRAR)}
            emptyTitle="Nada por cobrar"
            emptyDescription="Cuando el Carnicero confirme disponibilidad, aparecerán aquí con el precio real."
          />
        ),
      },
      {
        value: "proceso",
        label: "Pagados / en proceso",
        count: filter(EN_PROCESO).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Ya marcaste el pago (o están en cierre).</p>
            <p>El Carnicero corta o Contable cierra el ciclo. Aquí es seguimiento: tu cobro ya quedó listo.</p>
          </>
        ),
        content: <PedidosTable pedidos={filter(EN_PROCESO)} emptyTitle="Nada en proceso" timer="cola" />,
      },
      {
        value: "historico",
        label: "Histórico",
        count: filter(HISTORICO).length,
        hint: (
          <>
            <p className="font-medium text-foreground">Pedidos ya cerrados.</p>
            <p>Archivados, rechazados o cancelados. Solo consulta.</p>
          </>
        ),
        content: <PedidosTable pedidos={filter(HISTORICO)} timer="ninguno" emptyTitle="Sin histórico aún" />,
      },
    ];
  }, [q.data]);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Comercial"
        description="Verifica pedidos, ajusta faltantes, cobra tras el stock y marca «Pago listo» para liberar el corte."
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
